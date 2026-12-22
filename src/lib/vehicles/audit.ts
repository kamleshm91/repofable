import { segmentObbDistance, type Obb } from "../audit/geometry";
import type { Route } from "./types";
import { ROUTE_HALF_WIDTH } from "./types";

export interface VehicleViolation {
  route: string;
  building: number;
  distance: number;
}

/**
 * Independent check of the vehicle paths: every segment of every route, widened by the widest vehicle, must clear every
 * building's oriented box. Uses the audit's own geometry, not the planner's blocker.
 */
export function checkVehicleRoutes(routes: readonly Route[], buildings: readonly Obb[]): VehicleViolation[] {
  const out: VehicleViolation[] = [];
  for (const r of routes) {
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1];
      const b = r.points[i];
      const minX = Math.min(a.x, b.x) - 40;
      const maxX = Math.max(a.x, b.x) + 40;
      const minZ = Math.min(a.z, b.z) - 40;
      const maxZ = Math.max(a.z, b.z) + 40;
      buildings.forEach((o, bi) => {
        if (o.x < minX || o.x > maxX || o.z < minZ || o.z > maxZ) return;
        const d = segmentObbDistance(a, b, o);
        if (d < ROUTE_HALF_WIDTH - 0.05) out.push({ route: r.id, building: bi, distance: d });
      });
    }
  }
  return out;
}
