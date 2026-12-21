import { useEffect } from "react";
import { useWorldStore } from "@/store/world";
import type { LayoutModel } from "@/types";
import { TOWN } from "../navigation";
import { doorWorld } from "./buildingKit";
import { leaveBuilding, teleportTo } from "./interactions";
import { PLAYER_SCALE } from "./state";

/** Nearest point on any street to (x, z): where to stand when teleporting to a folder, whose rectangle is mostly houses. */
export function nearestRoadPoint(layout: Pick<LayoutModel, "roads">, x: number, z: number): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bd = Infinity;
  for (const r of layout.roads) {
    for (let i = 0; i + 1 < r.points.length; i++) {
      const a = r.points[i];
      const b = r.points[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2));
      const px = a.x + dx * t;
      const pz = a.z + dz * t;
      const d = Math.hypot(px - x, pz - z);
      if (d < bd) {
        bd = d;
        best = { x: px, z: pz };
      }
    }
  }
  return best;
}

/** Where to stand to face a lot's door: a little way in front of the door itself (so its prompt is in reach), looking at it. */
export function arrivalAt(lot: LayoutModel["lots"][number], isTownHall = false): { x: number; z: number; yaw: number } {
  const fx = Math.sin(lot.rotationY);
  const fz = Math.cos(lot.rotationY);
  const door = doorWorld(lot, isTownHall);
  if (door) return { x: door.x + fx * 2.2 * PLAYER_SCALE, z: door.z + fz * 2.2 * PLAYER_SCALE, yaw: lot.rotationY };
  const d = lot.length / 2 + 1.6 * PLAYER_SCALE;
  return { x: lot.x + fx * d, z: lot.z + fz * d, yaw: lot.rotationY };
}

/**
 * Search and the breadcrumb pick a focus; in walk mode that means "take me there": the courier appears in front of the building (or on the
 * street nearest the folder) and the focus goes back to the town, so the code panel opens only when they read a book inside.
 */
export function useFocusTeleport(layout: LayoutModel) {
  useEffect(() => {
    return useWorldStore.subscribe((state, prev) => {
      if (!state.walk.mode || state.focus === prev.focus) return;
      const f = state.focus;
      if (f.kind === "building") {
        if (state.walk.inside) leaveBuilding();
        const lot = layout.lots.find((l) => l.fileId === f.id);
        if (!lot) return;
        const hall = layout.landmarks.find((l) => l.kind === "town_hall")?.refId;
        const a = arrivalAt(lot, lot.fileId === hall);
        teleportTo(a.x, a.z, a.yaw);
        useWorldStore.getState().focusOn(TOWN);
      } else if (f.kind === "district") {
        const d = layout.districts.find((x) => x.folderId === f.id);
        if (!d) return;
        if (state.walk.inside) leaveBuilding();
        const p = nearestRoadPoint(layout, d.x, d.z) ?? { x: d.x, z: d.z };
        teleportTo(p.x, p.z, 0);
        useWorldStore.getState().focusOn(TOWN);
      }
    });
  }, [layout]);
}

