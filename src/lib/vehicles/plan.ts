import { hash32, mulberry32 } from "../layout/random";
import { roadProfile } from "./profile";
import { KINDS, KIND_LIST, UNITS_PER_M, type Route, type VehicleKind, type VehicleSpec } from "./types";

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


