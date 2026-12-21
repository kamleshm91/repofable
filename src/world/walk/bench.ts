/** A bench the courier can sit on: its centre, which way the seat faces (model front is +Z) and the point just in front of it to stand up at. */
export interface Seat {
  x: number;
  z: number;
  /** Direction the sitter faces, as the model's rotationY. */
  rotationY: number;
  /** Bench scale; the seat height and reach follow it. */
  scale: number;
  standX: number;
  standZ: number;
}

/** How far in front of the bench centre the courier is put when standing up: clear of the bench's footprint, in bench scales. */
export const STAND_OFFSET = 1.0;

export function seatFor(item: { x: number; z: number; rotationY: number; scale: number }): Seat {
  const fx = Math.sin(item.rotationY);
  const fz = Math.cos(item.rotationY);
  return { x: item.x, z: item.z, rotationY: item.rotationY, scale: item.scale, standX: item.x + fx * STAND_OFFSET * item.scale, standZ: item.z + fz * STAND_OFFSET * item.scale };
}

/** Seats from a prop plan: every item that is a bench, in plan order. */
export function benchSeats(items: readonly { asset: string; x: number; z: number; rotationY: number; scale: number }[]): Seat[] {
  return items.filter((i) => i.asset === "bench").map(seatFor);
}

/** The closest seat within `reach` of a point, or null. */
export function nearestSeat(seats: readonly Seat[], x: number, z: number, reach: number): Seat | null {
  let best: Seat | null = null;
  let bd = reach;
  for (const s of seats) {
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}
