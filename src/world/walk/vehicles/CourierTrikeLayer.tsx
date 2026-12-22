/* eslint-disable react-hooks/immutability -- the rig is an imperative three.js object posed every frame, which this rule cannot model */
"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { InstancedMesh, MeshBasicMaterial, Object3D, PlaneGeometry } from "three";
import { TRIKE } from "@/lib/vehicles";
import type { LayoutModel } from "@/types";
import { pushOut, type CollisionWorld } from "../../stream/collision";
import { ride } from "../ride";
import { PLAYER_SCALE, walkState } from "../state";
import { buildCourierTrike, fillBasket } from "./courierTrike";
import { poseRig } from "./models";

const TRACKS = 160;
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
  const rig = useMemo(() => buildCourierTrike(), []);
  const mesh = useRef<InstancedMesh>(null);
  const o = useMemo(() => new Object3D(), []);
  const geo = useMemo(() => new PlaneGeometry(0.34, 1.1), []);
  const mat = useMemo(() => new MeshBasicMaterial({ color: "#6d5636", transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), []);
  const tracks = useRef(Array.from({ length: TRACKS }, () => ({ age: TRACK_LIFE, x: 0, z: 0, h: 0 })));
  const next = useRef(0);
  const lastTrack = useRef({ x: 1e9, z: 1e9 });
  const shown = useRef(-1);

  // Where it waits, and which three buildings nearest the square are waiting for a parcel (real files, nearest first).
  useEffect(() => {
    const sq = layout.landmarks.find((l) => l.kind === "square");
    const p = parkSpot(collision, walkState.x, walkState.z);
    ride.parked = { x: p.x, z: p.z, heading: openHeading(collision, p.x, p.z, Math.atan2((sq?.x ?? 0) - p.x, (sq?.z ?? 0) - p.z)) };
    const ox = sq?.x ?? 0;
    const oz = sq?.z ?? 0;
    ride.parcels = [...layout.lots].sort((a, b) => Math.hypot(a.x - ox, a.z - oz) - Math.hypot(b.x - ox, b.z - oz) || (a.fileId < b.fileId ? -1 : 1)).slice(0, 3).map((l) => l.fileId);
    ride.parcelVersion++;
    ride.on = false;
  }, [layout, collision]);

  useEffect(() => () => void geo.dispose(), [geo]);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    if (shown.current !== ride.parcelVersion && rig.sockets.basket) {
      shown.current = ride.parcelVersion;
      const colors = ride.parcels.map((id) => layout.lots.find((l) => l.fileId === id)?.style.wallColor ?? "#F6E3C4");
      fillBasket(rig.sockets.basket, colors);
    }
    const pose = ride.on ? ride.state : { x: ride.parked.x, z: ride.parked.z, heading: ride.parked.heading, v: 0, steer: 0 };
    rig.root.position.set(pose.x, 0, pose.z);
    rig.root.rotation.y = pose.heading;
    // Rider only while riding (the walking courier is drawn by the player).
    rig.sockets.seat.visible = ride.on;
    poseRig(rig, ride.on ? ride.odo : 0, ride.on ? pose.v : 0, t, pose.steer, 0);
    // Rolls a little on the turn, and the bell nods when rung.
    rig.body.rotation.z = ride.on ? -pose.steer * Math.min(1, Math.abs(pose.v) / 10) * 0.25 : 0;
    const bellAge = performance.now() / 1000 - ride.bell;
    rig.body.rotation.x = bellAge < 0.25 ? Math.sin(bellAge * 40) * 0.02 * (1 - bellAge / 0.25) : 0;

    // Tire tracks: two stripes behind the rear wheels, one pair every 1.1 units, fading over TRACK_LIFE seconds.
    const m = mesh.current;
    if (!m) return;
    if (ride.on && Math.abs(pose.v) > 1 && Math.hypot(pose.x - lastTrack.current.x, pose.z - lastTrack.current.z) > 1.1) {
      lastTrack.current = { x: pose.x, z: pose.z };
      const side = [-1, 1];
      for (const sd of side) {
        const tr = tracks.current[next.current++ % TRACKS];
        tr.age = 0;
        tr.h = pose.heading;
        tr.x = pose.x - Math.sin(pose.heading) * 0.78 * PLAYER_SCALE + Math.cos(pose.heading) * 0.5 * PLAYER_SCALE * sd;
        tr.z = pose.z - Math.cos(pose.heading) * 0.78 * PLAYER_SCALE - Math.sin(pose.heading) * 0.5 * PLAYER_SCALE * sd;
      }
    }
    tracks.current.forEach((tr, i) => {
      tr.age += dt;
      const life = Math.max(0, 1 - tr.age / TRACK_LIFE);
      o.position.set(tr.x, 0.04, tr.z);
      o.rotation.set(-Math.PI / 2, 0, -tr.h);
      o.scale.set(life, 1, 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <primitive object={rig.root} />
      <instancedMesh ref={mesh} args={[geo, mat, TRACKS]} frustumCulled={false} />
    </>
  );
}
