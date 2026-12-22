import { hash32, mulberry32 } from "../layout/random";
import { roadProfile } from "./profile";
import { pointAt, type Blocker } from "./routes";
import { KINDS, KIND_LIST, UNITS_PER_M, type ParkedSpec, type Route, type VehicleKind, type VehicleSpec } from "./types";

export const COLORWAYS = 6;

/** One ambient vehicle per about this much road, never fewer than one on every route of 40 units or more. */
const ROAD_PER_VEHICLE = 55;
const MAX_VEHICLES = 160;

function pickKind(rng: () => number, allowed: readonly VehicleKind[]): VehicleKind {
  const total = allowed.reduce((s, k) => s + KINDS[k].weight, 0);
  let r = rng() * total;
  for (const k of allowed) {
    r -= KINDS[k].weight;
    if (r <= 0) return k;
  }
  return allowed[0];
}

/**
 * The ambient fleet: deterministic from the route list and the repo seed. Longer routes carry more vehicles; the stagecoach
 * only runs on the widest road. No randomness beyond the seeded generator keyed on ids.
 */
export function planVehicles(routes: readonly Route[], seed: number): VehicleSpec[] {
  if (routes.length === 0) return [];
  const widest = Math.max(...routes.map((r) => r.width));
  const total = routes.reduce((s, r) => s + r.length, 0);
  const want = Math.min(MAX_VEHICLES, Math.max(4, Math.round(total / ROAD_PER_VEHICLE)));
  // A single-lane street carries one vehicle at a time (two meeting head-on would have nowhere to pass); a two-lane street takes as many as its length suits.
  const cap = routes.map((r) => (roadProfile(r.width).lanes === 1 ? 1 : Infinity));
  // Even spread: every route of 40 units or more gets one, the rest are shared out by length with the largest-remainder method (no random
  // clumps), and a single-lane street never takes more than one.
  const counts: number[] = routes.map((r) => (r.length >= 40 ? 1 : 0));
  let used = counts.reduce((a, b) => a + b, 0);
  const spare = Math.max(0, want - used);
  const quota = routes.map((r) => (spare * r.length) / total);
  routes.forEach((r, i) => {
    const take = Math.min(Math.floor(quota[i]), cap[i] - counts[i]);
    counts[i] += take;
    used += take;
  });
  const order = routes.map((r, i) => ({ i, frac: quota[i] - Math.floor(quota[i]) + (hash32(`${r.id}:${seed}`) % 1000) / 1e6 })).sort((x, y) => y.frac - x.frac);
  for (const { i } of order) {
    if (used >= want) break;
    if (counts[i] < cap[i]) {
      counts[i]++;
      used++;
    }
  }
  const out: VehicleSpec[] = [];
  // One stagecoach always runs on the longest of the widest roads: the main street.
  const mainRoute = routes.reduce((best, r, i) => (r.width >= widest - 0.01 && r.length > (routes[best].width >= widest - 0.01 ? routes[best].length : 0) ? i : best), 0);
  routes.forEach((route, ri) => {
    for (let k = 0; k < counts[ri]; k++) {
      const id = `veh:${route.id}:${k}`;
      const g = mulberry32(hash32(`${id}:${seed}`));
      // A vehicle must fit inside its lane, so the broad wagons stay on the main streets and the narrow lanes get bikes, scooters and small carts.
      const lane = roadProfile(route.width).laneWidth;
      const fits = KIND_LIST.filter((kind) => KINDS[kind].halfWidth * 2 + 0.2 <= lane);
      const allowed = (fits.length ? fits : (["bicycle"] as const)).filter((kind) => kind !== "stagecoach" || (route.width >= widest - 0.01 && route.length >= 60));
      let kind = ri === mainRoute && k === 0 && route.length >= 40 && allowed.includes("stagecoach") ? "stagecoach" : pickKind(g, allowed);
      // The stagecoach is an occasional sight: keep at most one per route.
      if (kind === "stagecoach" && out.some((v) => v.kind === "stagecoach" && v.route === ri)) kind = "horse-wagon";
      const [lo, hi] = KINDS[kind].speed;
      out.push({
        id,
        kind,
        route: ri,
        // Evenly spaced along the street (with a little jitter), so no stretch carries a cluster.
        s0: ((k + 0.25 + g() * 0.5) / Math.max(1, counts[ri])) * route.length,
        dir: g() < 0.5 ? 1 : -1,
        speed: (lo + g() * (hi - lo)) * UNITS_PER_M,
        colorway: Math.floor(g() * COLORWAYS),
        seed: Math.floor(g() * 1e9),
      });
    }
  });
  return out;
}

export interface LotRef {
  x: number;
  z: number;
  archetype: string;
}

/** Which kinds suit a neighbour: wagons by barns, handcarts and trikes by shops and the plaza, bikes and scooters by homes. */
const BY_NEIGHBOUR: Record<string, readonly VehicleKind[]> = {
  barn: ["horse-wagon", "donkey-cart"],
  workshop: ["donkey-cart", "handcart"],
  shop: ["handcart", "market-trike"],
  plaza: ["handcart", "market-trike"],
  library: ["bicycle", "scooter"],
};
const HOME: readonly VehicleKind[] = ["bicycle", "scooter", "bicycle"];

/**
 * Set dressing that is always there, so some vehicles are visible even when no ambient one is near: parked on the verge
 * beside streets, in front of barns, shops and homes, and on the square. Only on clear ground.
 */
export function planParked(routes: readonly Route[], lots: readonly LotRef[], plaza: { x: number; z: number; r: number } | null, blocked: Blocker, seed: number): ParkedSpec[] {
  const out: ParkedSpec[] = [];
  // Placed carts and the houses bucketed in grids, so each spot looks at its neighbours only (a big town has thousands of both).
  const GAP = 11;
  const REACH = 26;
  const key = (i: number, j: number) => i * 73856093 + j * 19349663;
  const placed = new Map<number, ParkedSpec[]>();
  const clearOf = (x: number, z: number) => {
    if (blocked(x, z, 2.4)) return false;
    const ci = Math.floor(x / GAP);
    const cj = Math.floor(z / GAP);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const o of placed.get(key(i, j)) ?? []) if (Math.hypot(o.x - x, o.z - z) <= GAP) return false;
    return true;
  };
  const place = (p: ParkedSpec) => {
    out.push(p);
    const k = key(Math.floor(p.x / GAP), Math.floor(p.z / GAP));
    (placed.get(k) ?? placed.set(k, []).get(k)!).push(p);
  };
  const homes = new Map<number, number[]>();
  lots.forEach((l, i) => {
    const k = key(Math.floor(l.x / REACH), Math.floor(l.z / REACH));
    (homes.get(k) ?? homes.set(k, []).get(k)!).push(i);
  });
  /** The nearest house within REACH (the first in list order on a tie, as a full scan would find). */
  const nearest = (x: number, z: number): { lot: LotRef | null; d: number } => {
    const ci = Math.floor(x / REACH);
    const cj = Math.floor(z / REACH);
    const cand: number[] = [];
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) cand.push(...(homes.get(key(i, j)) ?? []));
    cand.sort((a, b) => a - b);
    let best: LotRef | null = null;
    let bd = Infinity;
    for (const li of cand) {
      const l = lots[li];
      const d = Math.hypot(l.x - x, l.z - z);
      if (d < bd) {
        bd = d;
        best = l;
      }
    }
    return { lot: best, d: bd };
  };
  routes.forEach((route, ri) => {
    for (let s = 10 + (hash32(`${route.id}:${seed}`) % 17); s < route.length - 8; s += 26) {
      const g = mulberry32(hash32(`parked:${route.id}:${Math.round(s)}:${seed}`));
      const p = pointAt(route, s);
      const side = g() < 0.5 ? 1 : -1;
      // On the verge beyond the footpath, far enough out for the widest cart to keep its wheels off it.
      const off = route.width / 2 + 2.1;
      const x = p.x + -p.tz * off * side;
      const z = p.z + p.tx * off * side;
      if (!clearOf(x, z)) continue;
      const { lot, d } = nearest(x, z);
      if (!lot || d > 26) continue;
      const kinds = BY_NEIGHBOUR[lot.archetype] ?? HOME;
      const kind = kinds[Math.floor(g() * kinds.length)];
      place({ id: `parked:${ri}:${Math.round(s)}`, kind, x, z, rotationY: Math.atan2(p.tx, p.tz) + (g() < 0.5 ? 0 : Math.PI), colorway: Math.floor(g() * COLORWAYS), near: lot.archetype });
    }
  });
  if (plaza) {
    // A market handcart and a trike at the plaza rim.
    for (let i = 0; i < 3; i++) {
      const a = (hash32(`plaza:${seed}`) % 100) / 100 * Math.PI * 2 + (i * Math.PI * 2) / 3 + 0.5;
      const x = plaza.x + Math.cos(a) * (plaza.r + 6);
      const z = plaza.z + Math.sin(a) * (plaza.r + 6);
      if (!clearOf(x, z)) continue;
      place({ id: `parked:plaza:${i}`, kind: i === 1 ? "market-trike" : "handcart", x, z, rotationY: -a + Math.PI / 2, colorway: i * 2, near: "plaza" });
    }
  }
  return out;
}
