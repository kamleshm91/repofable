/* eslint-disable react-hooks/immutability -- the rig is an imperative three.js object posed every frame, which this rule cannot model */
"use client";

import { planMarket } from "../../marketPlan";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Group, InstancedMesh, MeshBasicMaterial, Object3D, PlaneGeometry } from "three";
import { TRIKE } from "@/lib/vehicles";
import type { LayoutModel } from "@/types";
import { pushOut, type CollisionWorld } from "../../stream/collision";
import { ride, type OwnedVehicle } from "../ride";
import { PLAYER_SCALE, walkState } from "../state";
import { buildCourierTrike, fillBasket } from "./courierTrike";
import { buildRig, COURIER_LOOK, poseRig, WHEEL_MARKS, type Rig } from "./models";

const TRACKS = 480;
const TRACK_LIFE = 9;

/** Heading with the longest clear run ahead (up to 60 units), ties broken toward `toward`: the tricycle always starts facing open ground. */
function openHeading(collision: CollisionWorld, x: number, z: number, toward: number): number {
  let best = toward;
  let bestRun = -1;
  for (let k = 0; k < 16; k++) {
    const h = toward + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * ((Math.PI * 2) / 16);
    let run = 0;
    while (run < 60 && !collision.near(x + Math.sin(h) * run, z + Math.cos(h) * run, TRIKE.radius).some((f) => pushOut(f, x + Math.sin(h) * run, z + Math.cos(h) * run, TRIKE.radius) !== null)) run += 1;
    if (run > bestRun + 0.5) {
      bestRun = run;
      best = h;
    }
  }
  return best;
}

/** First clear spot near the courier's start for the parked tricycle (plain data: deterministic). */
function parkSpot(collision: CollisionWorld, x: number, z: number): { x: number; z: number } {
  const clear = (px: number, pz: number) => !collision.near(px, pz, TRIKE.radius + 0.4).some((f) => pushOut(f, px, pz, TRIKE.radius + 0.4) !== null);
  for (let r = 5; r < 26; r += 2) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + 0.6;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      if (clear(px, pz)) return { x: px, z: pz };
    }
  }
  return { x, z: z + 6 };
}

/** The delivery tricycle: parked near the start until ridden, draws the basket with the active parcels, the rider, and tire tracks on the ground. */
export function CourierTrikeLayer({ layout, collision }: { layout: LayoutModel; collision: CollisionWorld }) {
  const courierRig = useMemo(() => buildCourierTrike(), []);
  const holder = useMemo(() => new Group(), []);
  // Every vehicle the courier owns: the delivery trike plus anything claimed from the street (built once, kept for the session).
  const rigs = useRef(new Map<string, Rig>());
  const rigFor = (v: OwnedVehicle, parked: boolean): Rig => {
    if (v.id === "courier") return courierRig;
    const key = `${v.id}:${parked ? "p" : "d"}`;
    let r = rigs.current.get(key);
    if (!r) {
      // Ridden by the courier, so the rider wears the courier's clothes (not the stranger who drove it before, D-105).
      r = buildRig(v.kind, v.colorway, parked, COURIER_LOOK);
      r.root.traverse((o) => {
        if ("castShadow" in o) o.castShadow = true;
      });
      rigs.current.set(key, r);
      holder.add(r.root);
    }
    return r;
  };
  const rig = courierRig;
  const mesh = useRef<InstancedMesh>(null);
  const o = useMemo(() => new Object3D(), []);
  const geo = useMemo(() => new PlaneGeometry(0.34, 1.1), []);
  const mat = useMemo(() => new MeshBasicMaterial({ color: "#6d5636", transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), []);
  const tracks = useRef(Array.from({ length: TRACKS }, () => ({ age: TRACK_LIFE, x: 0, z: 0, h: 0, w: 1 })));
  const next = useRef(0);
  const lastTrack = useRef({ x: 1e9, z: 1e9 });
  const shown = useRef(-1);

  // Where it waits, and which three buildings nearest the square are waiting for a parcel (real files, nearest first).
  useEffect(() => {
    const sq = layout.landmarks.find((l) => l.kind === "square");
    // It waits just outside the market (vehicles stay out of the square), on the street at its first entrance.
    const market = planMarket(layout);
    const gate = market && market.entrances.length ? market.entrances[0] : null;
    // Out from the way in, across the verge, to the footpath beyond the field's edge (D-108).
    const edge = market ? Math.max(market.shape.fieldHw, market.shape.fieldHd) - Math.min(market.shape.hw, market.shape.hd) + 4 : 0;
    const want = market ? (gate ? { x: gate.x + gate.nx * edge, z: gate.z + gate.nz * edge } : { x: market.x, z: market.z + market.shape.fieldHd + 4 }) : { x: walkState.x, z: walkState.z };
    const p = parkSpot(collision, want.x, want.z);
    ride.parked = { x: p.x, z: p.z, heading: openHeading(collision, p.x, p.z, Math.atan2((sq?.x ?? 0) - p.x, (sq?.z ?? 0) - p.z)) };
    const ox = sq?.x ?? 0;
    const oz = sq?.z ?? 0;
    ride.parcels = [...layout.lots].sort((a, b) => Math.hypot(a.x - ox, a.z - oz) - Math.hypot(b.x - ox, b.z - oz) || (a.fileId < b.fileId ? -1 : 1)).slice(0, 3).map((l) => l.fileId);
    ride.parcelVersion++;
    ride.on = false;
    ride.cur = { id: "courier", kind: "market-trike", colorway: 0 };
    ride.stash = [];
    ride.curVersion++;
  }, [layout, collision]);

  useEffect(() => () => void geo.dispose(), [geo]);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    if (shown.current !== ride.parcelVersion && courierRig.sockets.basket) {
      shown.current = ride.parcelVersion;
      const colors = ride.parcels.map((id) => layout.lots.find((l) => l.fileId === id)?.style.wallColor ?? "#F6E3C4");
      fillBasket(courierRig.sockets.basket, colors);
    }
    // Hide every rig, then show the ones in use: the current vehicle and those left standing.
    courierRig.root.visible = false;
    for (const r of rigs.current.values()) r.root.visible = false;
    const poseOf = ride.on ? ride.state : { x: ride.parked.x, z: ride.parked.z, heading: ride.parked.heading, v: 0, steer: 0 };
    const curRig = rigFor(ride.cur, false);
    curRig.root.visible = true;
    curRig.root.position.set(poseOf.x, 0, poseOf.z);
    curRig.root.rotation.y = poseOf.heading;
    // Rider only while riding (the walking courier is drawn by the player).
    curRig.sockets.seat.visible = ride.on;
    poseRig(curRig, ride.on ? ride.odo : 0, ride.on ? poseOf.v : 0, t, poseOf.steer, 0);
    // Rolls a little on the turn, and the bell nods when rung.
    curRig.body.rotation.z = ride.on ? -poseOf.steer * Math.min(1, Math.abs(poseOf.v) / 10) * 0.25 : 0;
    const bellAge = performance.now() / 1000 - ride.bell;
    curRig.body.rotation.x = bellAge < 0.25 ? Math.sin(bellAge * 40) * 0.02 * (1 - bellAge / 0.25) : 0;
    for (const v of ride.stash) {
      const r = rigFor(v, true);
      r.root.visible = true;
      r.sockets.seat.visible = false;
      r.root.position.set(v.x, 0, v.z);
      r.root.rotation.y = v.heading;
      poseRig(r, 0, 0, 0, 0, 0);
    }
    const pose = poseOf;

    // Tire tracks: one stripe per wheel of the vehicle being ridden (see WHEEL_MARKS), one set every 1.1 units, fading over TRACK_LIFE seconds.
    const m = mesh.current;
    if (!m) return;
    if (ride.on && Math.abs(pose.v) > 1 && Math.hypot(pose.x - lastTrack.current.x, pose.z - lastTrack.current.z) > 1.1) {
      lastTrack.current = { x: pose.x, z: pose.z };
      const sin = Math.sin(pose.heading);
      const cos = Math.cos(pose.heading);
      for (const wheel of WHEEL_MARKS[ride.cur.kind]) {
        const tr = tracks.current[next.current++ % TRACKS];
        tr.age = 0;
        tr.h = pose.heading;
        // Model-space (right, forward) to world, turned by the heading: x' = x cos + z sin, z' = -x sin + z cos.
        tr.x = pose.x + (wheel.x * cos + wheel.z * sin) * PLAYER_SCALE;
        tr.z = pose.z + (-wheel.x * sin + wheel.z * cos) * PLAYER_SCALE;
        tr.w = (wheel.w * PLAYER_SCALE) / 0.34;
      }
    }
    tracks.current.forEach((tr, i) => {
      tr.age += dt;
      const life = Math.max(0, 1 - tr.age / TRACK_LIFE);
      o.position.set(tr.x, 0.04, tr.z);
      o.rotation.set(-Math.PI / 2, 0, -tr.h);
      o.scale.set(life * tr.w, 1, 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <primitive object={rig.root} />
      <primitive object={holder} />
      <instancedMesh ref={mesh} args={[geo, mat, TRACKS]} frustumCulled={false} />
    </>
  );
}
