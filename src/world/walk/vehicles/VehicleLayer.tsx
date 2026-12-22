"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Frustum, Matrix4, Vector3 } from "three";
import { useWorldStore } from "@/store/world";
import type { LayoutModel } from "@/types";
import { animalPose } from "../../life";
import { townsfolk } from "../tripPlan";
import { QUALITY_SETTINGS } from "../../quality";
import { world as scene } from "../interactions";
import { walkState } from "../state";
import type { VehiclePlan } from "../vehiclePlan";
import { Fleet, fleetHandle, vehicleDebug } from "./Fleet";
import { disposeVehicleAssets } from "./models";

/** Ambient traffic and parked set dressing. Reads the plan, owns a Fleet, steps it every frame. */
export function VehicleLayer({ layout, plan, debug }: { layout: LayoutModel; plan: VehiclePlan; debug: boolean }) {
  const quality = useWorldStore((s) => s.quality);
  const reduced = useWorldStore((s) => s.reducedMotion);
  const settings = QUALITY_SETTINGS[quality];
  const folk = settings.villagers;
  const fleet = useMemo(
    () => new Fleet(plan, { maxActive: reduced ? 0 : settings.vehicles, maxParked: settings.parkedVehicles, shadows: settings.shadows }),
    [plan, reduced, settings.vehicles, settings.parkedVehicles, settings.shadows],
  );
  const links = useWorldStore((s) => s.deps?.links ?? null);
  const villagers = useMemo(() => townsfolk(layout, folk, links, settings.decor), [layout, folk, links, settings.decor]);
  const camera = useThree((s) => s.camera);
  const frustum = useMemo(() => new Frustum(), []);
  const m4 = useMemo(() => new Matrix4(), []);
  const v3 = useMemo(() => new Vector3(), []);
  const near = useRef<typeof villagers>([]);
  const scanned = useRef(-9);

  useEffect(() => {
    if (debug) (window as unknown as { __vehicles: unknown }).__vehicles = { debug: vehicleDebug, plan, positions: () => fleet.positions() };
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
    // Villagers near the player, refreshed twice a second.
    if (t - scanned.current > 0.5) {
      scanned.current = t;
      near.current = villagers.filter((a) => {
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
