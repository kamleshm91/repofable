import type { LotLayout } from "@/types";

/** The square is guaranteed at least this much clear ground around its center. */
export const PLAZA_MIN_RADIUS = 3;
// Big squares first: the walker is 3 units tall, so a market needs real room for stalls, a fountain and a promenade between them.
const PLAZA_RADII = [22, 18, 16, 13, 10.5, 8.5, 7, 5.5, 4.5, PLAZA_MIN_RADIUS];
const CELL = 20;

/** Distance from a point to an axis-aligned rectangle (0 when inside). */
function distanceToRect(px: number, pz: number, lot: LotLayout): number {
  const dx = Math.max(Math.abs(px - lot.x) - lot.width / 2, 0);
  const dz = Math.max(Math.abs(pz - lot.z) - lot.length / 2, 0);
  return Math.hypot(dx, dz);
}

/**
 * Finds the free ground closest to the town's center for the square.
 * A treemap fills the whole rectangle, so the exact center is usually a building; the
 * square goes at the nearest street crossing instead. Larger squares are preferred while
 * they still fit reasonably near the center.
 */
export function findPlazaCenter(lots: LotLayout[], width: number, depth: number): { x: number; z: number } {
  const grid = new Map<string, LotLayout[]>();
  const cellOf = (v: number) => Math.floor(v / CELL);
  for (const lot of lots) {
    for (let cx = cellOf(lot.x - lot.width / 2); cx <= cellOf(lot.x + lot.width / 2); cx++) {
      for (let cz = cellOf(lot.z - lot.length / 2); cz <= cellOf(lot.z + lot.length / 2); cz++) {
        const key = `${cx},${cz}`;
        const list = grid.get(key);
        if (list) list.push(lot);
        else grid.set(key, [lot]);
      }
    }
  }

  const isFree = (x: number, z: number, radius: number): boolean => {
    if (Math.abs(x) + radius > width / 2 || Math.abs(z) + radius > depth / 2) return false;
    for (let cx = cellOf(x - radius); cx <= cellOf(x + radius); cx++) {
      for (let cz = cellOf(z - radius); cz <= cellOf(z + radius); cz++) {
        for (const lot of grid.get(`${cx},${cz}`) ?? []) {
          if (distanceToRect(x, z, lot) < radius) return false;
        }
      }
    }
    return true;
  };

  const maxRing = Math.hypot(width, depth) / 2;
  const nearLimit = 0.2 * Math.min(width, depth);
  for (const radius of PLAZA_RADII) {
    const isLast = radius === PLAZA_MIN_RADIUS;
    // Sample rings outward from the center; the first free point is the closest.
    for (let ring = 0; ring <= maxRing; ring += 2) {
      if (!isLast && ring > nearLimit) break;
      const samples = ring === 0 ? 1 : Math.ceil((2 * Math.PI * ring) / 2);
      for (let k = 0; k < samples; k++) {
        const angle = (2 * Math.PI * k) / samples;
        const x = ring * Math.cos(angle);
        const z = ring * Math.sin(angle);
        if (isFree(x, z, radius)) return { x, z };
      }
    }
  }
  return { x: 0, z: 0 }; // no free ground at all: unreachable for towns this layout produces
}
