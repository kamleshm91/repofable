import { hash32, mulberry32 } from "@/lib/layout/random";
import { COLORWAYS } from "./plan";
import { pointAt } from "./routes";
import type { ParkedSpec, Route, VehicleKind } from "./types";

/**
 * Where a town parks (D-099). Parked vehicles stand in places made for them, never loose on the verge:
 *
 *   lay-by     a paved bay just beyond the footpath, two vehicles long, parallel to the street, near the houses they belong to
 *   car park   a marked row of nose-in bays beyond the footpath: one beside the market for the traders' carts, and in a bigger town more
 *              along its main streets (one for every CAR_PARK_HOUSES houses, at least CAR_PARK_GAP apart)
 *
 * Pads are laid out from the street's own frame: `angle` is the street's direction (atan2(tx, tz), as for road strips), `length` runs along
 * the street and `depth` away from it. Pure and deterministic.
 */
export interface ParkingPad {
  id: string;
  kind: "layby" | "carpark";
  x: number;
  z: number;
  angle: number;
  length: number;
  depth: number;
  /** Unit vector away from the street (the pad's depth axis). */
  nx: number;
  nz: number;
  /** Bays along the pad, centre to centre. */
  bays: number;
}

export interface LotRef {
  x: number;
  z: number;
  archetype: string;
}

/** A box in the boxOnStreet convention: half sizes across (local x) and along (local z), turned by rotationY. */
type Box = { x: number; z: number; hw: number; hd: number; rotationY: number };

/** Bay sizes: a lay-by bay holds the longest cart (a horse wagon, 8.2) end on; a car-park bay the widest (3.4) side on. */
export const LAYBY = { bay: 9.2, depth: 4.2, every: 64 } as const;
export const CAR_PARK = { bay: 4.4, depth: 9.6 } as const;
export const CAR_PARK_HOUSES = 600;
export const CAR_PARK_GAP = 150;
/** Clear ground between the pad and the street's edge (the footpath's outer edge). */
const PAD_GAP = 0.3;
/** Or set back past the street lamps (which stand about 2.6 beyond the footpath), reached between them. */
const BEHIND_LAMPS = 3.8;

/** Which kinds suit a neighbour: wagons by barns, handcarts and trikes by shops, bikes and scooters by homes. */
const BY_NEIGHBOUR: Record<string, readonly VehicleKind[]> = {
  barn: ["horse-wagon", "donkey-cart"],
  workshop: ["donkey-cart", "handcart"],
  shop: ["handcart", "market-trike"],
  library: ["bicycle", "scooter"],
};
const HOME: readonly VehicleKind[] = ["bicycle", "scooter", "bicycle", "handcart"];
const TRADERS: readonly VehicleKind[] = ["handcart", "market-trike", "donkey-cart", "horse-wagon", "market-trike", "handcart"];
const VISITORS: readonly VehicleKind[] = ["donkey-cart", "handcart", "horse-wagon", "market-trike", "bicycle", "scooter"];

export interface ParkingInput {
  routes: readonly Route[];
  lots: readonly LotRef[];
  /** The market square (centre and radius), if the town has one. */
  plaza: { x: number; z: number; r: number } | null;
  /** True where a disc of radius r is not free ground (houses, trees, fences, props...). */
  blocked: (x: number, z: number, r: number) => boolean;
  /** True where a box touches any street or footpath. */
  onStreet: (box: Box) => boolean;
  seed: number;
}

export function planParking({ routes, lots, plaza, blocked, onStreet, seed }: ParkingInput): { pads: ParkingPad[]; parked: ParkedSpec[] } {
  const pads: ParkingPad[] = [];
  const parked: ParkedSpec[] = [];
  const key = (i: number, j: number) => i * 73856093 + j * 19349663;
  // Pads already laid, bucketed, so a new one checks its neighbours only.
  const CELL = 32;
  const padCells = new Map<number, ParkingPad[]>();
  const reach = (p: ParkingPad) => Math.hypot(p.length, p.depth) / 2;
  const nearPad = (x: number, z: number, r: number) => {
    const ci = Math.floor(x / CELL);
    const cj = Math.floor(z / CELL);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const p of padCells.get(key(i, j)) ?? []) if (Math.hypot(p.x - x, p.z - z) < reach(p) + r + 3) return true;
    return false;
  };
  const housesCell = 26;
  const homes = new Map<number, number[]>();
  lots.forEach((l, i) => {
    const k = key(Math.floor(l.x / housesCell), Math.floor(l.z / housesCell));
    (homes.get(k) ?? homes.set(k, []).get(k)!).push(i);
  });
  const nearestHouse = (x: number, z: number): { lot: LotRef | null; d: number } => {
    const ci = Math.floor(x / housesCell);
    const cj = Math.floor(z / housesCell);
    let best: { lot: LotRef | null; d: number; i: number } = { lot: null, d: Infinity, i: -1 };
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++)
        for (const li of homes.get(key(i, j)) ?? []) {
          const d = Math.hypot(lots[li].x - x, lots[li].z - z);
          if (d < best.d || (d === best.d && li < best.i)) best = { lot: lots[li], d, i: li };
        }
    return best;
  };

  /** A pad at arc length s of a route, on one side (+1 left of travel, -1 right), or null where it would not be on free ground. */
  const padAt = (route: Route, s: number, side: 1 | -1, kind: ParkingPad["kind"], bays: number, back = PAD_GAP): ParkingPad | null => {
    const p = pointAt(route, s);
    const nx = -p.tz * side;
    const nz = p.tx * side;
    const length = kind === "layby" ? LAYBY.bay * bays : CAR_PARK.bay * bays;
    const depth = kind === "layby" ? LAYBY.depth : CAR_PARK.depth;
    // A pad on a bend would leave the straight it was measured on: both ends must sit the same distance from the street.
    const a = pointAt(route, s - length / 2);
    const b = pointAt(route, s + length / 2);
    if (Math.abs(a.tx * b.tx + a.tz * b.tz) < 0.995) return null;
    const off = route.width / 2 + back + depth / 2;
    const x = p.x + nx * off;
    const z = p.z + nz * off;
    const angle = Math.atan2(p.tx, p.tz);
    if (onStreet({ x, z, hw: depth / 2, hd: length / 2, rotationY: angle })) return null;
    if (plaza && Math.hypot(x - plaza.x, z - plaza.z) < plaza.r + 1.5 + Math.hypot(length, depth) / 2) return null;
    if (nearPad(x, z, Math.hypot(length, depth) / 2)) return null;
    // Free ground all over it: a grid of samples, each a disc of the sample spacing.
    for (let u = -length / 2 + 1; u <= length / 2 - 1 + 1e-6; u += 2)
      for (let v = -depth / 2 + 1; v <= depth / 2 - 1 + 1e-6; v += 2) if (blocked(x + p.tx * u + nx * v, z + p.tz * u + nz * v, 1.1)) return null;
    return { id: `${kind}:${route.id}:${Math.round(s)}:${side}`, kind, x, z, angle, length, depth, nx, nz, bays };
  };
  const lay = (pad: ParkingPad) => {
    pads.push(pad);
    const k = key(Math.floor(pad.x / CELL), Math.floor(pad.z / CELL));
    (padCells.get(k) ?? padCells.set(k, []).get(k)!).push(pad);
  };
  /** Vehicles in a pad's bays: some bays empty (a seeded share), at least one taken. */
  const fill = (pad: ParkingPad, kinds: readonly VehicleKind[], near: string, share: number) => {
    const g = mulberry32(hash32(`${pad.id}:${seed}`));
    const tx = Math.sin(pad.angle);
    const tz = Math.cos(pad.angle);
    let taken = 0;
    for (let i = 0; i < pad.bays; i++) {
      const last = i === pad.bays - 1 && taken === 0;
      if (!last && g() > share) continue;
      const u = (i - (pad.bays - 1) / 2) * (pad.length / pad.bays);
      const kind = kinds[Math.floor(g() * kinds.length)];
      // Lay-bys: end on, either way along the street. Car parks: nose in or backed in.
      const rotationY = pad.kind === "layby" ? pad.angle + (g() < 0.5 ? 0 : Math.PI) : Math.atan2(pad.nx, pad.nz) + (g() < 0.7 ? 0 : Math.PI);
      parked.push({ id: `parked:${pad.id}:${i}`, kind, x: pad.x + tx * u, z: pad.z + tz * u, rotationY, colorway: Math.floor(g() * COLORWAYS), near });
      taken++;
    }
  };

  // The market's car park first: the nearest free stretch of verge to the square, on any street.
  if (plaza && routes.length) {
    const bays = Math.max(4, Math.min(8, Math.round(4 + lots.length / 200)));
    const spots: Array<{ route: Route; s: number; side: 1 | -1; d: number }> = [];
    for (const route of routes)
      for (let s = 12; s < route.length - 12; s += 4)
        for (const side of [1, -1] as const) {
          const p = pointAt(route, s);
          const off = route.width / 2 + PAD_GAP + CAR_PARK.depth / 2;
          const d = Math.hypot(p.x - p.tz * side * off - plaza.x, p.z + p.tx * side * off - plaza.z);
          if (d < plaza.r + 120) spots.push({ route, s, side, d });
        }
    spots.sort((a, b) => a.d - b.d || (a.route.id < b.route.id ? -1 : a.route.id > b.route.id ? 1 : a.s - b.s || a.side - b.side));
    // Nearest first; a car park may stand back behind the lamp row (BEHIND_LAMPS), and a crowded verge takes fewer bays.
    search: for (const n of [bays, Math.max(3, bays - 2), 3])
      for (const sp of spots)
        for (const back of [PAD_GAP, BEHIND_LAMPS]) {
          const pad = padAt(sp.route, sp.s, sp.side, "carpark", n, back);
          if (!pad) continue;
          lay(pad);
          fill(pad, TRADERS, "plaza", 0.8);
          break search;
        }
  }
  // A bigger town's car parks: along its widest streets, spread over the whole of them, CAR_PARK_GAP apart.
  const extra = Math.min(6, Math.floor(lots.length / CAR_PARK_HOUSES));
  if (extra > 0) {
    const widest = Math.max(...routes.map((r) => r.width));
    const mains = routes.filter((r) => r.width >= widest - 1e-6);
    const stations: Array<{ route: Route; s: number }> = [];
    for (const route of mains) for (let s = 14; s < route.length - 14; s += 8) stations.push({ route, s });
    // Evenly spaced first choices round the main streets, each falling back to the stations after it.
    for (let k = 0; k < extra && stations.length; k++) {
      const start = Math.floor(((k + 0.5) * stations.length) / extra);
      for (let t = 0; t < stations.length / extra; t++) {
        const { route, s } = stations[(start + t) % stations.length];
        const p = pointAt(route, s);
        if (pads.some((q) => q.kind === "carpark" && Math.hypot(q.x - p.x, q.z - p.z) < CAR_PARK_GAP)) continue;
        const side: 1 | -1 = hash32(`${route.id}:${Math.round(s)}`) % 2 === 0 ? 1 : -1;
        const other: 1 | -1 = side === 1 ? -1 : 1;
        const pad = padAt(route, s, side, "carpark", 6) ?? padAt(route, s, other, "carpark", 6) ?? padAt(route, s, side, "carpark", 6, BEHIND_LAMPS) ?? padAt(route, s, other, "carpark", 6, BEHIND_LAMPS);
        if (!pad) continue;
        // The pad stands off the street, to one side: the gap is kept between the car parks themselves, not just their street points.
        if (pads.some((q) => q.kind === "carpark" && Math.hypot(q.x - pad.x, q.z - pad.z) < CAR_PARK_GAP)) continue;
        lay(pad);
        fill(pad, VISITORS, "carpark", 0.65);
        break;
      }
    }
  }
  // Lay-bys along every street, where houses are: one every LAYBY.every, on the side with the nearer house.
  routes.forEach((route) => {
    for (let s = 14 + (hash32(`${route.id}:${seed}`) % 23); s < route.length - 14; s += LAYBY.every) {
      const p = pointAt(route, s);
      const look = route.width / 2 + 6;
      const left = nearestHouse(p.x - p.tz * look, p.z + p.tx * look);
      const right = nearestHouse(p.x + p.tz * look, p.z - p.tx * look);
      const order: Array<1 | -1> = left.d <= right.d ? [1, -1] : [-1, 1];
      for (const side of order) {
        const house = side === 1 ? left : right;
        if (!house.lot || house.d > 26) continue;
        // Two bays where the verge is clear; one between the lamp posts where it is not.
        const pad = padAt(route, s, side, "layby", 2) ?? padAt(route, s, side, "layby", 1) ?? padAt(route, s + 6, side, "layby", 1) ?? padAt(route, s - 6, side, "layby", 1);
        if (!pad) continue;
        lay(pad);
        fill(pad, BY_NEIGHBOUR[house.lot.archetype] ?? HOME, house.lot.archetype, 0.6);
        break;
      }
    }
  });
  return { pads, parked };
}
