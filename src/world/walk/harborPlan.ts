import type { RepoModel } from "@/types";
import { hash32 } from "@/lib/layout/random";
import { dependencyCounts } from "@/lib/town/harbor";
import type { IslandPlan, WalkableRect } from "../island";

/** The south shore (+z) is the harbor side: a pier runs out from the island's edge, dependency boats moor along it, other boats sail past. */
export interface PierPlan {
  x: number;
  /** Deck runs from `z0` (on the beach) to `z1` (out in the water). */
  z0: number;
  z1: number;
  width: number;
}

export interface MooredBoat {
  /** Package name, painted on the hull. */
  name: string;
  /** Files that import it (sizes the boat). */
  uses: number;
  x: number;
  z: number;
  /** Heading: the bow points out to sea (+z) with a small seeded yaw. */
  rot: number;
  length: number;
  hue: number;
  sail: boolean;
  /** -1 west of the pier, +1 east: the name plate faces the pier. */
  side: -1 | 1;
}

export interface Cruiser {
  id: string;
  kind: "sail" | "row" | "ferry";
  /** Lane: the boat shuttles along x between `x0` and `x1` at this z. */
  z: number;
  x0: number;
  x1: number;
  speed: number;
  phase: number;
  length: number;
  hue: number;
}

export interface HarborPlan {
  pier: PierPlan;
  boats: MooredBoat[];
  cruisers: Cruiser[];
  walkable: WalkableRect[];
}

export const MAX_MOORED = 12;
// Look-dev placeholders only (never shown for a real repo): neutral names, no real project's dependencies.
const DEMO_DEPS = [
  { name: "web-kit", uses: 30 },
  { name: "http-tools", uses: 22 },
  { name: "templates", uses: 14 },
  { name: "cli-kit", uses: 9 },
  { name: "typing", uses: 5 },
  { name: "os", uses: 2 },
];
const SLIP = 9;

/** Distance travelled along a lane of length `len` back and forth: a triangle wave, so a boat sails out, turns and sails back. */
export function pingPong(d: number, len: number): { s: number; dir: 1 | -1 } {
  const m = ((d % (2 * len)) + 2 * len) % (2 * len);
  return m < len ? { s: m, dir: 1 } : { s: 2 * len - m, dir: -1 };
}

/** Where a cruiser is at time `t` (seconds) and which way it faces (heading 0 = +z, so +x travel is pi/2). */
export function cruiserAt(c: Cruiser, t: number): { x: number; z: number; heading: number; moving: boolean } {
  const len = c.x1 - c.x0;
  const { s, dir } = pingPong(t * c.speed + c.phase * len, len);
  // Turns around smoothly near each end instead of snapping.
  const edge = Math.min(s, len - s);
  const turn = Math.min(1, edge / 6);
  const heading = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  const bank = (1 - turn) * 0.9 * (dir > 0 ? -1 : 1);
  return { x: c.x0 + s, z: c.z + (1 - turn) * 3 * dir * (s < len / 2 ? 1 : -1), heading: heading + bank, moving: true };
}

/** Pure and seeded: the same repo always gets the same harbor. Dependency boats exist only if imports were parsed (we never invent any). */
export function planHarbor(island: IslandPlan, repo: RepoModel | undefined, seed: string, centerX: number, demo = false): HarborPlan {
  const hw = island.width / 2;
  const edge = island.depth / 2;
  // `demo` is a debug-only look-dev switch (?harborDemo=1&debug=1) for repos that were never deep scanned; real data is never invented in normal use.
  const deps = demo ? DEMO_DEPS : repo ? dependencyCounts(repo).slice(0, MAX_MOORED) : [];
  const rows = Math.max(2, Math.ceil(deps.length / 2));
  const x = Math.max(-hw + island.radius + 12, Math.min(hw - island.radius - 12, centerX));
  const pier: PierPlan = { x, z0: edge - 5, z1: edge + 8 + rows * SLIP, width: 5 };
  const max = deps[0]?.uses ?? 1;
  const boats: MooredBoat[] = deps.map((d, i) => {
    const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2);
    const h = hash32(`${seed}:boat:${d.name}`);
    const length = 5 + 5 * Math.sqrt(d.uses / max);
    return {
      name: d.name,
      uses: d.uses,
      x: x + side * (pier.width / 2 + 1.6 + length * 0.1),
      z: edge + 8 + row * SLIP + length * 0.35,
      rot: (((h % 100) / 100) - 0.5) * 0.12,
      length,
      hue: (h >>> 8) % 360,
      sail: (h >>> 4) % 3 !== 0,
      side,
    };
  });
  // Traffic lanes beyond the moorings: wide enough to cross the whole island front.
  const reach = hw + 60;
  const lanes: Cruiser[] = [];
  const kinds: Cruiser["kind"][] = ["sail", "row", "ferry", "sail", "row"];
  for (let i = 0; i < 5; i++) {
    const h = hash32(`${seed}:cruiser:${i}`);
    const kind = kinds[i];
    lanes.push({
      id: `cruiser:${i}`,
      kind,
      z: pier.z1 + 22 + i * 20,
      x0: -reach,
      x1: reach,
      speed: kind === "row" ? 2.2 : kind === "ferry" ? 4 : 3.2 + (h % 10) / 10,
      phase: ((h >>> 5) % 1000) / 1000,
      length: kind === "ferry" ? 12 : kind === "row" ? 4.4 : 7.5,
      hue: (h >>> 12) % 360,
    });
  }
  return { pier, boats, cruisers: lanes, walkable: [{ x0: pier.x - pier.width / 2, x1: pier.x + pier.width / 2, z0: pier.z0, z1: pier.z1 }] };
}
