import { hash32, round3 } from "../layout/random";
import { pickEntryPoint } from "../layout/entry";
import { compareStrings } from "../layout/sort";
import { classifyFile } from "../village/classify";
import { makeGarden } from "./garden";
import { APRON, BACK, SETBACK, newFill, placeBlock, tryPlace, type BlockFill, type QueueItem } from "./fill";
import { BLOCK_H, BLOCK_W, buildSkeleton, corridorHalf, type Skeleton } from "./skeleton";
import { BEACH_DEPTH, makeHeightAt, makeShoreZ } from "./terrain";
import type { Fence, GardenItem, Side, TownBuilding, TownDistrict, TownPlan, TownPlot, TownProp } from "./types";
import type { FileNode, FolderNode, RepoModel } from "@/types";

/*
 * planTown(repo): roads first, folders second (D-052).
 *   1 skeleton from the file count, 2 blocks (the faces between roads), 3 zoning: folders bin-packed onto blocks in tree order,
 *   4 plots along each block's four sides with doors on the street, 5 town hall on the plaza, 6 lamps, signposts, gate arches.
 * Pure and deterministic: no Math.random, every seed is a path hash.
 */

export const ROOT = "(root)";
const DOC_EXT = new Set(["md", "mdx", "txt", "rst"]);
const BIG_DISTRICT = 12; // a district this big starts on a fresh block instead of sharing one
const LAMP_SPACING = 12.5;
const LAMP_MARGIN = 8;
export const DOOR_PATH_WIDTH = 1.5;

interface Raw {
  node: FileNode | FolderNode;
  district: string;
  folderId: string;
}

function walk(folder: FolderNode, district: string | null, out: Raw[], entryId: string | null, depth: number): void {
  const files = folder.children.filter((c): c is FileNode => c.kind === "file").sort((a, b) => compareStrings(a.id, b.id));
  const dirs = folder.children.filter((c): c is FolderNode => c.kind === "folder").sort((a, b) => compareStrings(a.id, b.id));
  for (const f of files) if (f.id !== entryId) out.push({ node: f, district: district ?? ROOT, folderId: folder.id });
  for (const d of dirs) {
    if (d.synthetic) out.push({ node: d, district: district ?? ROOT, folderId: folder.id });
    else walk(d, depth === 0 ? d.id : district, out, entryId, depth + 1);
  }
}

const isDoc = (r: Raw) => r.district === ROOT && r.node.kind === "file" && DOC_EXT.has(r.node.ext);

/** About a third of the rows lie above the plaza: the hill. */
export const plazaRowFor = (rows: number): number => Math.min(3, Math.max(1, Math.round(rows * 0.3)));

function sizeFor(count: number): { cols: number; rows: number } {
  const cells = Math.ceil(count / 30) + 1;
  const rows = Math.max(2, Math.ceil(Math.sqrt(cells / 1.3)));
  const cols = Math.max(2, 2 * Math.ceil(cells / rows / 2));
  return { cols, rows };
}

interface Attempt {
  sk: Skeleton;
  fills: Map<string, BlockFill>;
  leftover: QueueItem[];
  dropped: string[];
}

function attempt(items: QueueItem[], docs: QueueItem[], cols: number, rows: number, heightAt: (x: number, z: number) => number, plazaRow: number): Attempt {
  const sk = buildSkeleton(cols, rows, heightAt, plazaRow);
  const half = cols / 2;
  const fills = new Map<string, BlockFill>();
  for (const b of sk.blocks) if (b.kind === "plots") fills.set(b.id, newFill(b));
  const dropped: string[] = [];
  const dsCount = new Map<string, number>();
  for (const it of [...items, ...docs]) dsCount.set(it.district, (dsCount.get(it.district) ?? 0) + 1);

  // beachfront: documentation goes on the promenade side (S) of the last row, alternating west and east of the boulevard
  const front = sk.blocks.filter((b) => b.row === rows - 1 && b.kind === "plots").sort((a, b) => Math.abs(a.col + 0.5) - Math.abs(b.col + 0.5) || a.col - b.col);
  const docQ = [...docs];
  for (const b of front) {
    const f = fills.get(b.id)!;
    while (docQ.length && tryPlace(f, "S", docQ[0])) docQ.shift();
  }

  // two halves of the town, each filled in a serpentine: consecutive blocks are always neighbours
  const seq = (west: boolean) => {
    const out: string[] = [];
    // rows are visited by distance from the plaza (south first on ties), so the town grows outward from the square
    const order = Array.from({ length: rows }, (_, r) => r).sort((a, b) => Math.abs(a - plazaRow) - Math.abs(b - plazaRow) || b - a);
    for (const [k, r] of order.entries()) {
      const cs: number[] = [];
      for (let k = 0; k < half; k++) cs.push(west ? -1 - k : k);
      if (k % 2 === 1) cs.reverse();
      for (const c of cs) {
        const b = sk.blocks.find((x) => x.col === c && x.row === r)!;
        if (b.kind === "plots") out.push(b.id);
      }
    }
    return out;
  };
  const halves = [{ ids: seq(true), q: [] as QueueItem[] }, { ids: seq(false), q: [] as QueueItem[] }];

  // districts keep tree order; each goes to the lighter half; a very big one is cut into runs
  const byDistrict: QueueItem[][] = [];
  for (const it of [...docQ, ...items]) {
    const last = byDistrict[byDistrict.length - 1];
    if (last && last[0].district === it.district) last.push(it);
    else byDistrict.push([it]);
  }
  const total = items.length + docQ.length;
  const run = Math.max(8, Math.ceil(total * 0.3));
  for (const d of byDistrict) {
    for (let i = 0; i < d.length; i += run) {
      const lighter = halves[0].q.length <= halves[1].q.length ? halves[0] : halves[1];
      lighter.q.push(...d.slice(i, i + run));
    }
  }

  const leftover: QueueItem[] = [];
  for (const h of halves) {
    const q = h.q;
    for (const id of h.ids) {
      if (!q.length) break;
      const f = fills.get(id)!;
      // a block already holding an earlier district (the beachfront docs) is shared like any other
      let blockDone = false;
      for (const side of ["N", "S", "E", "W"] as Side[]) {
        if (blockDone) break;
        while (q.length) {
          const it = q[0];
          if (f.count > 0 && !f.districts.includes(it.district) && (dsCount.get(it.district) ?? 0) >= BIG_DISTRICT) {
            blockDone = true;
            break;
          }
          if (tryPlace(f, side, it)) q.shift();
          else break;
        }
        f.sides[side].closed = true;
      }
      // an item no side of an EMPTY block can take is dropped (cannot happen with the depth cap; kept as a guard)
      if (f.count === 0 && q.length) dropped.push(q.shift()!.id);
    }
    leftover.push(...q);
  }
  return { sk, fills, leftover, dropped };
}

export function planTown(repo: RepoModel): TownPlan {
  const seed = hash32(repo.id);
  const entry = pickEntryPoint(repo.root);
  const raws: Raw[] = [];
  walk(repo.root, null, raws, entry?.id ?? null, 0);
  const toItem = (r: Raw): QueueItem => ({ id: r.node.id, folderId: r.folderId, district: r.district, spec: classifyFile(r.node, false) });
  const docs = raws.filter(isDoc).map(toItem);
  const rest = raws.filter((r) => !isDoc(r)).map(toItem);
  // root files first (they sit next to the plaza), then folders in tree order
  rest.sort((a, b) => (a.district === ROOT ? 0 : 1) - (b.district === ROOT ? 0 : 1));

  let { cols, rows } = sizeFor(rest.length + docs.length);
  rows = Math.max(3, rows);
  // the terrain depends on where the plaza row and the promenade fall, so a trial skeleton (flat) gives those two lines first
  const terrainFor = (c: number, r: number) => {
    const plazaRow = plazaRowFor(r);
    const trial = buildSkeleton(c, r, () => 0, plazaRow);
    const promenadeZ = trial.zs[r];
    const plazaZ = (trial.zs[plazaRow] + trial.zs[plazaRow + 1]) / 2;
    return { plazaRow, promenadeZ, plazaZ, heightAt: makeHeightAt(promenadeZ, seed, plazaZ) };
  };
  let t = terrainFor(cols, rows);
  let result = attempt(rest, docs, cols, rows, t.heightAt, t.plazaRow);
  for (let guard = 0; result.leftover.length && guard < 40; guard++) {
    if (guard % 2 === 0) cols += 2;
    else rows += 1;
    t = terrainFor(cols, rows);
    result = attempt(rest, docs, cols, rows, t.heightAt, t.plazaRow);
  }
  const { promenadeZ, heightAt, plazaRow } = t;
  const shoreZ = makeShoreZ(promenadeZ, seed);
  const { sk, fills } = result;

  // ---- buildings from the filled blocks
  const buildings: TownBuilding[] = [];
  const doorPaths: TownPlan["doorPaths"] = [];
  const addBuilding = (b: Omit<TownBuilding, "door" | "apron">, frontX: number, frontZ: number, outX: number, outZ: number, roadX: number, roadZ: number) => {
    const door = { x: round3(frontX + outX), z: round3(frontZ + outZ) };
    const apron = { x: round3(frontX + outX * (APRON.d / 2)), z: round3(frontZ + outZ * (APRON.d / 2)), w: APRON.w, l: APRON.d, rotationY: b.rotationY };
    buildings.push({ ...b, door, apron });
    doorPaths.push({ id: `path:${b.id}`, buildingId: b.id, from: door, to: { x: roadX, z: roadZ }, width: DOOR_PATH_WIDTH });
  };
  const plots: TownPlot[] = [];
  const gardens: GardenItem[] = [];
  const fences: Fence[] = [];
  const districtBlocks = new Map<string, string[]>();
  for (const b of sk.blocks) {
    const f = fills.get(b.id);
    if (!f) continue;
    b.districts = [...f.districts];
    for (const d of f.districts) districtBlocks.set(d, [...(districtBlocks.get(d) ?? []), b.id]);
    for (const p of placeBlock(f)) {
      const s = p.slot.item.spec;
      addBuilding(
        { id: p.slot.item.id, fileId: p.slot.item.id, folderId: p.slot.item.folderId, district: p.slot.item.district, blockId: b.id, side: p.slot.side, cls: s.cls, height: s.height, storeys: s.storeys, seed: s.seed, x: p.x, z: p.z, w: s.w, l: s.l, rotationY: p.rotationY },
        p.frontX, p.frontZ, p.outX, p.outZ, p.roadX, p.roadZ,
      );
      // the plot: frontage and depth come from the slot; its center lies between the street edge and the back fence
      const house = buildings[buildings.length - 1];
      const vc = (SETBACK - BACK) / 2;
      const plot: TownPlot = {
        id: `plot:${house.id}`,
        buildingId: house.id,
        blockId: b.id,
        x: round3(house.x + Math.sin(house.rotationY) * vc),
        z: round3(house.z + Math.cos(house.rotationY) * vc),
        w: p.slot.frontage,
        l: p.slot.depth,
        rotationY: house.rotationY,
      };
      plots.push(plot);
      const g = makeGarden(house, plot);
      gardens.push(...g.items);
      fences.push(g.fence);
    }
  }

  // ---- the bell tower on the plaza, door to the south
  const pz = sk.plaza;
  const hall = classifyFile(entry ?? ({ kind: "file", id: "bell-tower", path: "", name: "", ext: "", language: "other", bytes: 0, sha: "", parseStatus: "skipped" } as unknown as FileNode), true);
  const hallZ = pz.z1 - 7 - hall.l / 2;
  addBuilding(
    { id: entry?.id ?? "bell-tower", fileId: entry?.id ?? "bell-tower", folderId: repo.root.id, district: ROOT, blockId: "plaza", side: "plaza", cls: "town_hall", height: hall.height, storeys: hall.storeys, seed: hall.seed, x: 0, z: round3(hallZ), w: hall.w, l: hall.l, rotationY: 0 },
    0, round3(hallZ + hall.l / 2), 0, 1, 0, pz.z1,
  );

  // ---- props: lamps along every street, a signpost and a gate arch at each district's first block
  const props: TownProp[] = [];
  // door paths end on the street edge: a lamp must not stand there, so lamps slide along the street to the first free spot
  const pathEnds = new Map<string, Array<{ x: number; z: number }>>();
  const cell = (x: number, z: number) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
  for (const p of doorPaths) {
    const k = cell(p.to.x, p.to.z);
    pathEnds.set(k, [...(pathEnds.get(k) ?? []), p.to]);
  }
  const nearPath = (x: number, z: number): boolean => {
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        for (const q of pathEnds.get(cell(x + dx * 8, z + dz * 8)) ?? []) if (Math.hypot(q.x - x, q.z - z) < 2.2) return true;
    return false;
  };
  for (const e of sk.edges) {
    const len = Math.hypot(e.pb.x - e.pa.x, e.pb.z - e.pa.z);
    const usable = len - 2 * LAMP_MARGIN;
    const n = Math.max(2, Math.ceil(usable / LAMP_SPACING) + 1);
    const ux = (e.pb.x - e.pa.x) / len;
    const uz = (e.pb.z - e.pa.z) / len;
    for (let k = 0; k < n; k++) {
      const s = LAMP_MARGIN + (usable * k) / (n - 1);
      const side = k % 2 === 0 ? 1 : -1;
      const off = e.width / 2 + 0.5;
      const at = (t: number) => ({ x: round3(e.pa.x + ux * t - uz * off * side), z: round3(e.pa.z + uz * t + ux * off * side) });
      let pos = at(s);
      for (let step = 1; nearPath(pos.x, pos.z) && step <= 12; step++) pos = at(s + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * 0.8);
      props.push({ id: `lamp:${e.id}:${k}`, kind: "lamp", x: pos.x, z: pos.z, r: 0.15 });
    }
  }
  const districts: TownDistrict[] = [];
  const names = new Map<string, FolderNode>();
  for (const c of repo.root.children) if (c.kind === "folder") names.set(c.id, c);
  const ids = [...districtBlocks.keys()].sort((a, b) => (a === ROOT ? -1 : b === ROOT ? 1 : compareStrings(a, b)));
  for (const id of ids) {
    const blocksOf = districtBlocks.get(id)!;
    const first = sk.blocks.find((b) => b.id === blocksOf[0])!;
    const folder = names.get(id);
    props.push({ id: `sign:${id}`, kind: "signpost", x: round3(first.x0 + 1.5), z: round3(first.z0 + 1.5), r: 0.5, districtId: id });
    props.push({ id: `gate:${id}`, kind: "gate-arch", x: round3(first.x1 - 1.5), z: round3(first.z0 + 1.5), r: 0.9, districtId: id });
    districts.push({ id, name: folder?.name ?? "High Street", path: folder?.path ?? "", files: buildings.filter((b) => b.district === id).length, blocks: blocksOf });
  }

  // ---- coast
  const xEast = sk.xs[sk.xs.length - 1];
  const xWest = sk.xs[0];
  const coast: TownPlan["coast"] = {
    shoreZ,
    promenadeZ,
    pier: { x: 0, z0: round3(promenadeZ + corridorHalf(sk.hSpec[rows]) + 1), z1: round3(shoreZ(0) + 38) },
    lighthouse: { x: round3(xEast + 6), z: round3(promenadeZ + 24) },
    beachDepth: BEACH_DEPTH,
  };
  const bounds = { minX: xWest - 12, minZ: -12, maxX: xEast + 12, maxZ: promenadeZ + BEACH_DEPTH + 40 };
  void BLOCK_W;
  void BLOCK_H;
  return {
    repoId: repo.id,
    seed,
    cols,
    rows,
    plazaRow,
    nodes: sk.nodes,
    edges: sk.edges,
    doorPaths,
    blocks: sk.blocks,
    plaza: sk.plaza,
    buildings,
    plots,
    gardens,
    fences,
    props,
    districts,
    coast,
    bounds,
    dropped: result.dropped,
    heightAt,
  };
}
