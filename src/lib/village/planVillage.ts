import { PLOT, STREET, GRID_CELL } from "../scale/bible";
import type { Obb } from "../audit/geometry";
import { pickEntryPoint } from "../layout/entry";
import { hash32, round3 } from "../layout/random";
import { compareStrings } from "../layout/sort";
import { buildBlock, composeBlock, makeItem, streetEdge, streetHalf, trunkPlots, type Block, type Item, type StreetKind } from "./blocks";
import { Cell, OccupancyGrid } from "./occupancy";
import { WATER_LEVEL, buildTerrain, groundHeight, riverShape } from "./terrain";
import type { FolderNode, RepoModel, Vec2, VillageBuffer, VillageBuilding, VillageDistrict, VillagePlan, VillagePlot, VillageProp, VillageStreet } from "@/types";

/*
 * The street-based site planner (R1). Strict order, each step asking the occupancy grid before it places anything:
 *   1 plaza, High Street and the river band, 2 road graph (trunk streets, side lanes, bridges and fords),
 *   3 plots and houses along both sides of every street (doors face the street), 4 neighbourhood buffers and signposts,
 *   5 lamps (props, nature, people come in later milestones and use the same grid), 6 terrain heights.
 * Pure and deterministic: no Math.random, every seed is a path hash.
 */

interface Frame {
  ox: number;
  oz: number;
  phi: number;
}
const toWorld = (f: Frame, x: number, z: number): Vec2 => ({
  x: round3(f.ox + x * Math.cos(f.phi) + z * Math.sin(f.phi)),
  z: round3(f.oz - x * Math.sin(f.phi) + z * Math.cos(f.phi)),
});
const shift = (f: Frame, x: number, z: number): Frame => {
  const p = toWorld(f, x, z);
  return { ox: p.x, oz: p.z, phi: f.phi };
};

const RING_SIDES = 48;
const BRIDGE_HALF = 10; // the deck spans the banks as well as the water
const LAMP_STEP = 12.5;
const specOf = (k: StreetKind) => (k === "main" ? STREET.main : STREET.lane);

function countFiles(folder: FolderNode): number {
  return folder.children.reduce((s, c) => s + (c.kind === "file" ? 1 : c.synthetic ? 1 : countFiles(c)), 0);
}

export function plazaRadiusFor(files: number): number {
  return Math.round(Math.min(28, Math.max(14, 12 + 0.25 * Math.sqrt(files))));
}

interface Junction {
  at: Vec2;
  trunkHw: number;
  laneHw: number;
}

export function planVillage(repo: RepoModel): VillagePlan {
  const seed = hash32(repo.id);
  const entry = pickEntryPoint(repo.root);
  const Rp = plazaRadiusFor(countFiles(repo.root));
  const ringR = Rp - 2.5;
  const dropped: string[] = [];

  // ---- the root: High Street houses, and the neighbourhood blocks that go to the wings
  const rootItems: Item[] = [];
  for (const c of repo.root.children) {
    if (c.kind === "file" ? c.id !== entry?.id : c.synthetic) rootItems.push({ ...makeItem(c, false), folderId: repo.root.id });
  }
  rootItems.sort((a, b) => compareStrings(a.id, b.id));
  const hsCap = 8;
  const east: Item[] = [];
  const west: Item[] = [];
  rootItems.slice(0, hsCap * 2).forEach((it, i) => (i % 2 === 0 ? east : west).push(it));
  const hsEast = trunkPlots(east, "main", Rp + 3);
  const hsWest = trunkPlots(west, "main", Rp + 3);
  const Xe = Math.max(hsEast.endZ, Rp + 24);
  const Xw = Math.max(hsWest.endZ, Rp + 24);
  const hsExtent = Math.max(hsEast.extent.left, hsEast.extent.right, hsWest.extent.left, hsWest.extent.right);

  // the river: a reserved band just beyond the High Street's western houses
  const xr = -(Xw + PLOT.riverBand / 2 + 10);
  const band: [number, number] = [xr - PLOT.riverBand / 2, xr + PLOT.riverBand / 2];
  const river = riverShape(xr, seed, PLOT.riverWidth / 2, PLOT.riverBand);

  const ctx = { entryId: entry?.id ?? null, bands: () => [] as never[] };
  const topBlocks: Block[] = [];
  for (const c of repo.root.children) {
    if (c.kind === "folder" && !c.synthetic) {
      const b = buildBlock(c, 1, ctx);
      if (b) topBlocks.push(b);
    }
  }
  const overflow = rootItems.slice(hsCap * 2);
  for (let i = 0; i < overflow.length; i += 14) {
    const n = i / 14 + 1;
    const t = trunkPlots(overflow.slice(i, i + 14), "lane");
    const e = streetEdge("lane");
    topBlocks.push({
      id: `${repo.root.id}#row${n}`, name: `${repo.root.name} row ${n}`, folderId: null, path: "", level: 1, virtual: true, kind: "lane",
      xMin: -Math.max(t.extent.left, e + 1), xMax: Math.max(t.extent.right, e + 1), length: t.endZ + 2, trunkEnd: t.endZ, plots: t.plots, rows: [], character: "residential",
    });
  }
  const wingKids: Block[][] = [[], []];
  const area = [0, 0];
  const sortedTop = [...topBlocks].sort((a, b) => (b.xMax - b.xMin) * b.length - (a.xMax - a.xMin) * a.length || compareStrings(a.id, b.id));
  for (const b of sortedTop) {
    const k = area[0] <= area[1] ? 0 : 1;
    wingKids[k].push(b);
    area[k] += (b.xMax - b.xMin) * b.length;
  }
  const rowStartZ = Math.max(Rp + 14, hsExtent + 12);
  const northFrame: Frame = { ox: 0, oz: 0, phi: Math.PI };
  const southFrame: Frame = { ox: 0, oz: 0, phi: 0 };
  // the north wing is turned half a circle, so its local x axis is mirrored against the world's
  const wing = (id: string, kids: Block[], bands: ReadonlyArray<readonly [number, number]>) =>
    composeBlock({ id, name: "High Street", folderId: null, path: "", level: 0, kind: "main", items: [], children: kids, startZ: 6, rowStartZ, bands });
  const north = wing(`${repo.root.id}#north`, wingKids[0], [[-band[1], -band[0]]]);
  const south = wing(`${repo.root.id}#south`, wingKids[1], [[band[0], band[1]]]);

  // ---- emit streets, houses, districts
  const streets: VillageStreet[] = [];
  const plots: VillagePlot[] = [];
  const buildings: VillageBuilding[] = [];
  const districts: VillageDistrict[] = [];
  const props: VillageProp[] = [];
  const buffers: VillageBuffer[] = [];
  const junctions: Junction[] = [];
  const patches: Array<{ x: number; z: number; r: number }> = [];
  const bridgeEnds: Array<{ at: Vec2; dir: number }> = [];

  /** A lane or street along constant world z that may cross the river band: becomes road, bridge or ford, road. */
  const emitHorizontal = (id: string, z: number, xa: number, xb: number, kind: StreetKind, name: string, folderId?: string) => {
    const lo = Math.min(xa, xb);
    const hi = Math.max(xa, xb);
    const spec = specOf(kind);
    const b0 = xr - BRIDGE_HALF;
    const b1 = xr + BRIDGE_HALF;
    const cuts: Array<[number, number, boolean]> = [];
    if (hi > b0 && lo < b1) {
      if (lo < b0) cuts.push([lo, b0, false]);
      cuts.push([Math.max(lo, b0), Math.min(hi, b1), true]);
      if (hi > b1) cuts.push([b1, hi, false]);
    } else cuts.push([lo, hi, false]);
    cuts.forEach(([a, b, cross], i) => {
      if (b - a < 0.01) return;
      const ford = cross && kind === "lane" && hash32(id) % 2 === 1;
      const pts = [{ x: round3(a), z: round3(z) }, { x: round3(b), z: round3(z) }];
      streets.push({
        id: `${id}~${i}`, kind: cross ? (ford ? "ford" : "bridge") : kind, points: pts,
        width: cross ? (kind === "main" ? STREET.main.carriageway : STREET.bridge.carriageway) : spec.carriageway,
        sidewalk: cross ? (kind === "main" ? STREET.main.sidewalk : 0) : spec.sidewalk, name, folderId,
      });
      if (cross) bridgeEnds.push({ at: pts[0], dir: -1 }, { at: pts[1], dir: 1 });
    });
  };

  const emitPlots = (block: Block, f: Frame, streetId: string, district: string) => {
    for (const p of block.plots) {
      const c = toWorld(f, p.bx, p.bz);
      const pc = toWorld(f, p.px, p.pz);
      const rot = round3(p.theta + f.phi);
      const door = toWorld(f, p.doorFrom.x, p.doorFrom.z);
      const sp = p.item.spec;
      buildings.push({ fileId: p.item.id, folderId: p.item.folderId, district, cls: sp.cls, x: c.x, z: c.z, y: 0, w: sp.w, l: sp.l, height: sp.height, storeys: sp.storeys, rotationY: rot, door, seed: sp.seed });
      plots.push({ fileId: p.item.id, streetId, x: pc.x, z: pc.z, w: p.pw, l: p.pl, rotationY: rot });
      streets.push({ id: `${p.item.id}#door`, kind: "path", points: [door, toWorld(f, p.doorTo.x, p.doorTo.z)], width: STREET.path.carriageway, sidewalk: 0, name: "path" });
    }
  };

  const emitRows = (block: Block, f: Frame, topId: string) => {
    const trunkSpec = specOf(block.kind);
    block.rows.forEach((row, k) => {
      const a = toWorld(f, row.x0, row.z);
      const b = toWorld(f, row.x1, row.z);
      emitHorizontal(`${block.id}#lane${k}`, a.z, a.x, b.x, row.kind, block.level === 0 ? `${block.id.endsWith("north") ? "North" : "South"} Row ${k + 1}` : block.name, block.folderId ?? undefined);
      junctions.push({ at: toWorld(f, 0, row.z), trunkHw: trunkSpec.carriageway / 2, laneHw: specOf(row.kind).carriageway / 2 });
      const crossing = toWorld(f, 0, row.z);
      patches.push({ x: crossing.x, z: crossing.z, r: round3(Math.max(trunkSpec.carriageway, specOf(row.kind).carriageway) * 0.68) });
      for (const ch of row.children) {
        const cf = shift(f, ch.x, row.z);
        const mouth = toWorld(cf, 0, 0);
        patches.push({ x: mouth.x, z: mouth.z, r: round3(specOf(ch.block.kind).carriageway * 0.68) });
        const isTop = block.level === 0 && !ch.block.virtual;
        const childTop = isTop ? (ch.block.folderId as string) : block.level === 0 ? "(root)" : topId;
        emitBlock(ch.block, cf, childTop);
        if (isTop) emitDistrict(ch.block, cf);
      }
    });
  };

  const emitBlock = (block: Block, f: Frame, topId: string) => {
    const spec = specOf(block.kind);
    streets.push({ id: `${block.id}#trunk`, kind: block.kind, points: [toWorld(f, 0, 0), toWorld(f, 0, block.trunkEnd)], width: spec.carriageway, sidewalk: spec.sidewalk, name: block.name, folderId: block.folderId ?? undefined });
    emitPlots(block, f, `${block.id}#trunk`, topId);
    emitRows(block, f, topId);
  };

  const emitDistrict = (b: Block, f: Frame) => {
    const id = b.folderId as string;
    const c = toWorld(f, (b.xMin + b.xMax) / 2, b.length / 2);
    districts.push({ id, folderId: id, path: b.path, name: b.name, level: 1, character: b.character, rect: { x: c.x, z: c.z, w: round3(b.xMax - b.xMin), l: round3(b.length), rotationY: round3(f.phi) } });
    const hw = streetHalf(b.kind);
    for (const s of [-1, 1]) {
      const p = toWorld(f, s * (hw + 1.3), 6);
      props.push({ id: `${id}#gate${s}`, kind: "gate_post", x: p.x, z: p.z, rotationY: round3(f.phi), r: 0.3, districtId: id });
    }
    const sp = toWorld(f, streetEdge(b.kind) - 0.3, -(streetEdge("main") + 1.4));
    props.push({ id: `${id}#sign`, kind: "signpost", x: sp.x, z: sp.z, rotationY: round3(f.phi), r: 0.45, districtId: id, text: b.name });
    // a hedge (shopfronts, homes, farms) or a stone wall (workshops, markets) on the left, far and right sides, in the 8 m gap
    const m = 2;
    const kind: VillageBuffer["kind"] = b.character === "workshop" || b.character === "market" ? "wall" : "hedge";
    const line: Array<[number, number]> = [[b.xMin - m, 6.5], [b.xMin - m, b.length + m], [b.xMax + m, b.length + m], [b.xMax + m, 6.5]];
    buffers.push({ districtId: id, kind, width: kind === "hedge" ? 1.2 : 0.5, points: line.map(([x, z]) => toWorld(f, x, z)) });
  };

  // plaza ring: every road ends on it
  const ring: Vec2[] = [];
  for (let i = 0; i <= RING_SIDES; i++) {
    const a = ((i % RING_SIDES) / RING_SIDES) * Math.PI * 2;
    ring.push({ x: round3(Math.cos(a) * ringR), z: round3(Math.sin(a) * ringR) });
  }
  streets.push({ id: "plaza#ring", kind: "lane", points: ring, width: 3, sidewalk: 0, name: "Market Square" });

  for (const [w, f] of [[north, northFrame], [south, southFrame]] as const) {
    if (w.rows.length === 0) continue; // a wing with no neighbourhoods has no street (and its stub would run back through the plaza)
    const spec = specOf("main");
    streets.push({ id: `${w.id}#trunk`, kind: "main", points: [toWorld(f, 0, ringR), toWorld(f, 0, w.trunkEnd)], width: spec.carriageway, sidewalk: spec.sidewalk, name: "High Street" });
    emitRows(w, f, "(root)");
  }

  // High Street: houses on both halves, the town hall closing the east end, the bridge to the far bank on the west
  const hs = specOf("main");
  const emitHs = (res: ReturnType<typeof trunkPlots>, phi: number, side: string) => {
    emitPlots({ plots: res.plots } as Block, { ox: 0, oz: 0, phi }, `high-street#${side}`, "(root)");
  };
  emitHs(hsEast, Math.PI / 2, "east");
  emitHs(hsWest, -Math.PI / 2, "west");
  streets.push({ id: "high-street#east", kind: "main", points: [{ x: round3(ringR), z: 0 }, { x: round3(Xe), z: 0 }], width: hs.carriageway, sidewalk: hs.sidewalk, name: "High Street" });
  emitHorizontal("high-street#west", 0, -ringR, xr - 22, "main", "High Street");
  if (entry) {
    const spec = makeItem(entry, true).spec;
    const cx = Xe + 5.5 + spec.l / 2;
    const door = { x: round3(cx - spec.l / 2 - 1), z: 0 };
    const rot = round3(-Math.PI / 2);
    buildings.push({ fileId: entry.id, folderId: repo.root.id, district: "(root)", cls: "town_hall", x: round3(cx), z: 0, y: 0, w: spec.w, l: spec.l, height: spec.height, storeys: spec.storeys, rotationY: rot, door, seed: spec.seed });
    plots.push({ fileId: entry.id, streetId: "high-street#east", x: round3(cx), z: 0, w: spec.w + 4, l: spec.l + 8, rotationY: rot });
    streets.push({ id: `${entry.id}#door`, kind: "path", points: [door, { x: round3(Xe), z: 0 }], width: STREET.path.carriageway, sidewalk: 0, name: "path" });
  }

  // ---- bounds
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  const grow = (x: number, z: number, r: number) => {
    minX = Math.min(minX, x - r);
    maxX = Math.max(maxX, x + r);
    minZ = Math.min(minZ, z - r);
    maxZ = Math.max(maxZ, z + r);
  };
  for (const s of streets) for (const p of s.points) grow(p.x, p.z, 4);
  for (const b of buildings) grow(b.x, b.z, Math.hypot(b.w, b.l) / 2);
  for (const bf of buffers) for (const p of bf.points) grow(p.x, p.z, 2);
  grow(0, 0, Rp);
  minX = Math.floor(minX - 12);
  minZ = Math.floor(minZ - 12);
  maxX = Math.ceil(maxX + 12);
  maxZ = Math.ceil(maxZ + 12);

  // ---- occupancy grid: water, roads, then houses (checked), door paths, yards, props
  const riverPts: Vec2[] = [];
  for (let z = minZ - 60; z <= maxZ + 60; z += 4) riverPts.push({ x: round3(river.xAt(z)), z });
  const grid = new OccupancyGrid(minX - 70, minZ - 70, maxX + 70, maxZ + 70, GRID_CELL);
  grid.markPolyline(riverPts, river.halfWidth + 0.5, Cell.Water);
  for (const s of streets) if (s.kind !== "path") grid.markPolyline(s.points, s.width / 2 + 0.5, Cell.Road);
  const placed: VillageBuilding[] = [];
  for (const b of buildings) {
    const o: Obb = { x: b.x, z: b.z, w: b.w, l: b.l, rotationY: b.rotationY };
    if (!grid.obbFree(o, [Cell.Water, Cell.Road, Cell.Building], 0)) {
      dropped.push(`${b.fileId}: footprint overlaps water, a road or a house`);
      continue;
    }
    grid.markObb(o, Cell.Building, 0);
    placed.push(b);
  }
  for (const s of streets) if (s.kind === "path") grid.markPolyline(s.points, s.width / 2 + 0.5, Cell.Road);
  for (const p of plots) grid.markObb({ x: p.x, z: p.z, w: p.w, l: p.l, rotationY: p.rotationY }, Cell.Yard, 0);

  const BLOCKED = [Cell.Road, Cell.Building, Cell.Water, Cell.Prop] as const;
  const kept: VillageProp[] = [];
  for (const p of props) {
    if (!grid.discFree(p, p.r + 0.1, BLOCKED)) {
      dropped.push(`${p.id}: ${p.kind} blocked by ${grid.at(p.x, p.z)}`);
      continue;
    }
    grid.markDisc(p, p.r + 0.1, Cell.Prop);
    kept.push(p);
  }
  props.length = 0;
  props.push(...kept, { id: "plaza#fountain", kind: "fountain", x: 0, z: 0, rotationY: 0, r: 3 });
  grid.markDisc({ x: 0, z: 0 }, 3.2, Cell.Prop);

  // ---- lamps: every street, every junction, both ends of every bridge, the plaza
  const lamps: VillageProp[] = [];
  const tryLamp = (id: string, at: Vec2, streetId?: string): boolean => {
    if (!grid.discFree(at, 0.3, BLOCKED)) return false;
    grid.markDisc(at, 0.3, Cell.Prop);
    lamps.push({ id, kind: "lamp", x: round3(at.x), z: round3(at.z), rotationY: 0, r: 0, streetId });
    return true;
  };
  for (const s of [...streets].sort((a, b) => compareStrings(a.id, b.id))) {
    if (s.kind === "path" || s.id === "plaza#ring") continue;
    const segLen: number[] = [];
    let len = 0;
    for (let i = 1; i < s.points.length; i++) {
      segLen.push(Math.hypot(s.points[i].x - s.points[i - 1].x, s.points[i].z - s.points[i - 1].z));
      len += segLen[i - 1];
    }
    if (len < 2) continue;
    const n = Math.max(1, Math.ceil(len / LAMP_STEP));
    const off = s.width / 2 + 0.9;
    const flip = hash32(s.id) % 2;
    for (let k = 0; k < n; k++) {
      const target = ((k + 0.5) * len) / n;
      const side = (k + flip) % 2 === 0 ? 1 : -1;
      let done = false;
      for (const nudge of [0, 1.5, -1.5, 3, -3]) {
        const t = Math.min(len - 0.2, Math.max(0.2, target + nudge));
        let acc = 0;
        let i = 0;
        while (i < segLen.length - 1 && acc + segLen[i] < t) acc += segLen[i++];
        const a = s.points[i];
        const b = s.points[i + 1];
        const u = (t - acc) / (segLen[i] || 1);
        const dx = (b.x - a.x) / (segLen[i] || 1);
        const dz = (b.z - a.z) / (segLen[i] || 1);
        for (const sd of [side, -side]) {
          if (tryLamp(`${s.id}#lamp${k}`, { x: a.x + (b.x - a.x) * u - dz * sd * off, z: a.z + (b.z - a.z) * u + dx * sd * off }, s.id)) {
            done = true;
            break;
          }
        }
        if (done) break;
      }
    }
  }
  junctions.forEach((j, i) => {
    for (const [sx, sz] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      if (tryLamp(`junction${i}`, { x: j.at.x + sx * (j.trunkHw + 0.9), z: j.at.z + sz * (j.laneHw + 0.9) })) break;
    }
  });
  bridgeEnds.forEach((e, i) => {
    for (const sd of [1, -1]) if (tryLamp(`bridge${i}`, { x: e.at.x + e.dir * 1.6, z: e.at.z + sd * 4.1 })) break;
  });
  // a lamp each side of every road mouth, then an even ring of them
  for (let q = 0; q < 4; q++) {
    const ax = Math.cos((q * Math.PI) / 2);
    const az = Math.sin((q * Math.PI) / 2);
    for (const sd of [-1, 1]) tryLamp(`plaza#mouth${q}${sd}`, { x: ax * (ringR - 2) - az * sd * 5.6, z: az * (ringR - 2) + ax * sd * 5.6 }, "plaza#ring");
  }
  const plazaLamps = Math.max(8, Math.ceil((2 * Math.PI * ringR) / 9));
  for (let k = 0; k < plazaLamps; k++) {
    const a = ((k + 0.5) / plazaLamps) * Math.PI * 2;
    for (const r of [ringR + 2.9, ringR - 2.9]) if (tryLamp(`plaza#lamp${k}`, { x: Math.cos(a) * r, z: Math.sin(a) * r }, "plaza#ring")) break;
  }
  props.push(...lamps);

  // ---- terrain heights, then each house's pad height
  const developed = (x: number, z: number) => {
    const k = grid.at(x, z);
    return k === Cell.Road || k === Cell.Yard || k === Cell.Building || k === Cell.Prop;
  };
  const terrain = buildTerrain({ seed, bounds: { minX, minZ, maxX, maxZ }, developed });
  const riverOut = { center: riverPts, halfWidth: river.halfWidth, band: river.band, level: WATER_LEVEL };
  for (const b of placed) b.y = round3(Math.round(groundHeight({ terrain, river: riverOut }, b.x, b.z) * 20) / 20);

  return {
    schemaVersion: 1,
    repoId: repo.id,
    seed,
    bounds: { minX, minZ, maxX, maxZ },
    plaza: { x: 0, z: 0, radius: Rp },
    streets,
    plots,
    buildings: placed,
    districts: districts.sort((a, b) => compareStrings(a.id, b.id)),
    props,
    buffers,
    junctions: patches,
    river: riverOut,
    forest: { minX: minX - 40, minZ: minZ - 40, maxX: maxX + 40, maxZ: maxZ + 40 },
    terrain,
    dropped,
  };
}
