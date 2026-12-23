"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Frustum, Matrix4, Vector3 } from "three";
import { useWorldStore } from "@/store/world";
import { animalPose, type Animal } from "../../life";
import { drawnFolk } from "../herd";
import { QUALITY_SETTINGS } from "../../quality";
import { world as scene } from "../interactions";
import { walkState } from "../state";
import type { VehiclePlan } from "../vehiclePlan";
import { Fleet, fleetHandle, vehicleDebug } from "./Fleet";
import { disposeVehicleAssets } from "./models";
import type { LayoutModel } from "@/types";
import { buildRoadGraph } from "../../roadGraph";
import { townStreets } from "../../streetNetwork";

/** Townspeople out borrowing a parked vehicle at once (D-105): enough to notice now and then, never a stampede to the car park. */
const BORROWERS = 3;

/** Ambient traffic and parked set dressing. Reads the plan, owns a Fleet, steps it every frame. */
export function VehicleLayer({ plan, debug, layout }: { plan: VehiclePlan; debug: boolean; layout?: LayoutModel }) {
  const quality = useWorldStore((s) => s.quality);
  const reduced = useWorldStore((s) => s.reducedMotion);
  const settings = QUALITY_SETTINGS[quality];
  // The streets people walk and the houses they live in, for the townspeople who borrow parked vehicles (D-105).
  const town = useMemo(() => (layout ? { graph: buildRoadGraph(townStreets(layout)), lots: layout.lots } : null), [layout]);
  const fleet = useMemo(
    () => new Fleet(plan, { maxActive: reduced ? 0 : settings.vehicles, maxParked: settings.parkedVehicles, shadows: settings.shadows, borrowers: reduced ? 0 : BORROWERS }, town),
    [plan, reduced, settings.vehicles, settings.parkedVehicles, settings.shadows, town],
  );
  const camera = useThree((s) => s.camera);
  const frustum = useMemo(() => new Frustum(), []);
  const m4 = useMemo(() => new Matrix4(), []);
  const v3 = useMemo(() => new Vector3(), []);
  const near = useRef<Animal[]>([]);
  const scanned = useRef(-9);

  useEffect(() => {
    if (debug) (window as unknown as { __vehicles: unknown }).__vehicles = { debug: vehicleDebug, plan, positions: () => fleet.positions(), fleet };
    fleetHandle.current = fleet;
    return () => {
      if (fleetHandle.current === fleet) fleetHandle.current = null;
      fleet.dispose();
    };
  }, [fleet, plan, debug]);
  useEffect(() => () => disposeVehicleAssets(), []);

  useFrame(({ clock, scene: three }, dt) => {
    if (!fleet.root.parent) three.add(fleet.root);
    const t = clock.elapsedTime;
    // Inside a building the courier stands on a stage far from the street: traffic follows the door.
    const px = scene.stage ? scene.outside.x : walkState.x;
    const pz = scene.stage ? scene.outside.z : walkState.z;
    // Villagers near the player, refreshed twice a second: the ones being drawn (D-096), so traffic never stops for someone you cannot see.
    if (t - scanned.current > 0.5) {
      scanned.current = t;
      near.current = drawnFolk.list.filter((a) => {
        const p = animalPose(a, t);
        return Math.hypot(p.x - px, p.z - pz) < 90;
      });
    }
    const people = near.current.map((a) => {
      const p = animalPose(a, t);
      return { x: p.x, z: p.z };
    });
    fleet.update(t, dt, { x: px, z: pz, speed: Math.hypot(walkState.vx, walkState.vz) }, people);
    // How many moving vehicles are in the camera's view (read by the e2e test).
    if (debug) {
      m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(m4);
      vehicleDebug.inView = fleet.positions().filter((p) => frustum.containsPoint(v3.set(p.x, 2, p.z))).length;
    }
  });
  return null;
}
