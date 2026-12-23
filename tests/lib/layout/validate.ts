import { expect } from "vitest";
import { PLAZA_MIN_RADIUS } from "@/lib/layout";
import type { FileNode, FolderNode, LayoutModel, RepoModel } from "@/types";

const ARCHETYPES = ["cottage", "townhouse", "tower", "barn", "hall", "workshop", "library", "shop", "cabin"];
const ROOFS = ["gable", "hip", "cone", "flat", "dome"];
const HEX = /^#[0-9a-f]{6}$/;
const EPS = 1e-6;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function idsOf(repo: RepoModel): { folders: Map<string, FolderNode>; nodes: Set<string> } {
  const folders = new Map<string, FolderNode>();
  const nodes = new Set<string>();
  const walk = (f: FolderNode) => {
    folders.set(f.id, f);
    nodes.add(f.id);
    for (const c of f.children) {
      if (c.kind === "folder") walk(c);
      else nodes.add((c as FileNode).id);
    }
  };
  walk(repo.root);
  return { folders, nodes };
}

/**
 * Runtime check that a LayoutModel matches docs/data-model.md section 4 and invariants 5 and 6.
 * TypeScript only checks the shape at compile time; this checks the values.
 */
export function validateLayout(layout: LayoutModel, repo: RepoModel): void {
  expect(layout.schemaVersion).toBe(1);
  expect(layout.repoId).toBe(repo.id);
  expect(finite(layout.bounds.width) && layout.bounds.width > 0).toBe(true);
  expect(finite(layout.bounds.depth) && layout.bounds.depth > 0).toBe(true);
  expect(layout.decor).toEqual([]);

  const { folders, nodes } = idsOf(repo);
  const hw = layout.bounds.width / 2;
  const hd = layout.bounds.depth / 2;

  // Districts: known folders, unique, inside the town and inside their parent district.
  const districts = new Map(layout.districts.map((d) => [d.folderId, d]));
  expect(districts.size).toBe(layout.districts.length);
  for (const d of layout.districts) {
    expect(folders.has(d.folderId), `district ${d.folderId} exists in repo (invariant 6)`).toBe(true); // invariant 6
    expect([d.x, d.z, d.width, d.length].every(finite) && d.width > 0 && d.length > 0).toBe(true);
    expect(d.tint >= 0 && d.tint < 1).toBe(true);
    expect(d.level).toBe(folders.get(d.folderId)?.depth);
    expect(typeof d.label).toBe("string");
    expect(d.x - d.width / 2).toBeGreaterThanOrEqual(-hw - EPS);
    expect(d.x + d.width / 2).toBeLessThanOrEqual(hw + EPS);
    expect(d.z - d.length / 2).toBeGreaterThanOrEqual(-hd - EPS);
    expect(d.z + d.length / 2).toBeLessThanOrEqual(hd + EPS);
    const parentPath = d.path.includes("/") ? d.path.slice(0, d.path.lastIndexOf("/")) : "";
    const parent = d.level === 0 ? null : [...districts.values()].find((p) => p.path === parentPath && p.level === d.level - 1);
    if (parent) {
      expect(d.x - d.width / 2).toBeGreaterThanOrEqual(parent.x - parent.width / 2 - EPS);
      expect(d.x + d.width / 2).toBeLessThanOrEqual(parent.x + parent.width / 2 + EPS);
      expect(d.z - d.length / 2).toBeGreaterThanOrEqual(parent.z - parent.length / 2 - EPS);
      expect(d.z + d.length / 2).toBeLessThanOrEqual(parent.z + parent.length / 2 + EPS);
    }
  }

  // Lots: known nodes, valid style, inside their district (invariant 5), no overlaps (invariant 5).
  const seen = new Set<string>();
  for (const lot of layout.lots) {
    expect(nodes.has(lot.fileId), `lot ${lot.fileId} exists in repo`).toBe(true); // invariant 6
    expect(seen.has(lot.fileId), `lot ${lot.fileId} is unique`).toBe(false);
    seen.add(lot.fileId);
    expect([lot.x, lot.z, lot.width, lot.length, lot.height, lot.rotationY].every(finite)).toBe(true);
    expect(lot.width).toBeGreaterThan(0);
    expect(lot.length).toBeGreaterThan(0);
    expect(lot.height).toBeGreaterThan(0);
    expect([0, round3(Math.PI)]).toContain(lot.rotationY);
    const s = lot.style;
    expect(ARCHETYPES).toContain(s.archetype);
    expect(ROOFS).toContain(s.roofStyle);
    for (const c of [s.wallColor, s.roofColor, s.accentColor]) expect(c).toMatch(HEX);
    expect(Number.isInteger(s.floors) && s.floors >= 1).toBe(true);
    expect(Number.isInteger(s.seed) && s.seed >= 0 && s.seed < 2 ** 32).toBe(true);

    const d = districts.get(lot.folderId);
    expect(d, `district for lot ${lot.fileId}`).toBeDefined();
    if (!d) continue;
    expect(lot.x - lot.width / 2).toBeGreaterThanOrEqual(d.x - d.width / 2 - EPS);
    expect(lot.x + lot.width / 2).toBeLessThanOrEqual(d.x + d.width / 2 + EPS);
    expect(lot.z - lot.length / 2).toBeGreaterThanOrEqual(d.z - d.length / 2 - EPS);
    expect(lot.z + lot.length / 2).toBeLessThanOrEqual(d.z + d.length / 2 + EPS);
  }

  // Overlaps: sweep along x so thousands of lots stay fast.
  const sorted = [...layout.lots].sort((a, b) => a.x - a.width / 2 - (b.x - b.width / 2));
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (b.x - b.width / 2 >= a.x + a.width / 2 - EPS) break;
      const overlapZ = Math.min(a.z + a.length / 2, b.z + b.length / 2) - Math.max(a.z - a.length / 2, b.z - b.length / 2);
      expect(overlapZ <= EPS, `lots ${a.fileId} and ${b.fileId} overlap`).toBe(true);
    }
  }

  // Roads.
  const roadIds = new Set<string>();
  for (const r of layout.roads) {
    expect(roadIds.has(r.id)).toBe(false);
    roadIds.add(r.id);
    expect(["street", "path", "bridge"]).toContain(r.kind);
    expect(r.width).toBeGreaterThan(0);
    expect(r.points.length).toBeGreaterThanOrEqual(2);
    for (const p of r.points) expect(finite(p.x) && finite(p.z)).toBe(true);
  }

  // Landmarks: the square sits on clear ground, the hall on its entry-point lot.
  const square = layout.landmarks.find((l) => l.kind === "square");
  expect(square, "town square").toBeDefined();
  if (square) {
    for (const lot of layout.lots) {
      const dx = Math.max(Math.abs(square.x - lot.x) - lot.width / 2, 0);
      const dz = Math.max(Math.abs(square.z - lot.z) - lot.length / 2, 0);
      expect(Math.hypot(dx, dz), `square clear of ${lot.fileId}`).toBeGreaterThanOrEqual(PLAZA_MIN_RADIUS - EPS);
    }
  }
  for (const m of layout.landmarks.filter((l) => l.kind === "town_hall")) {
    const lot = layout.lots.find((l) => l.fileId === m.refId);
    expect(lot, "town hall refers to a lot").toBeDefined();
    expect([m.x, m.z]).toEqual([lot?.x, lot?.z]);
    expect(lot?.style.archetype).toBe("hall");
  }
  for (const l of layout.landmarks) expect(finite(l.x) && finite(l.z)).toBe(true);
  // Greens (D-102): open ground, clear of every house and of every street's carriageway. Checked as plain booleans (one expect per green):
  // an expect per sample made the huge fixture's check take tens of seconds.
  for (const g of layout.landmarks.filter((l) => l.kind === "green")) {
    expect(finite(g.width) && finite(g.length) && (g.width ?? 0) > 0 && (g.length ?? 0) > 0, `green ${g.id} has a size`).toBe(true);
    const gw = (g.width ?? 0) / 2;
    const gl = (g.length ?? 0) / 2;
    const onLot = layout.lots.find((lot) => {
      const ox = Math.min(g.x + gw, lot.x + lot.width / 2) - Math.max(g.x - gw, lot.x - lot.width / 2);
      const oz = Math.min(g.z + gl, lot.z + lot.length / 2) - Math.max(g.z - gl, lot.z - lot.length / 2);
      return ox > EPS && oz > EPS;
    });
    expect(onLot?.fileId, `green ${g.id} clear of houses`).toBeUndefined();
    const through = layout.roads.find((r) =>
      r.points.slice(1).some((b, i) => {
        const a = r.points[i];
        if (Math.max(a.x, b.x) < g.x - gw || Math.min(a.x, b.x) > g.x + gw || Math.max(a.z, b.z) < g.z - gl || Math.min(a.z, b.z) > g.z + gl) return false;
        const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2);
        for (let k = 0; k <= n; k++) {
          const x = a.x + ((b.x - a.x) * k) / n;
          const z = a.z + ((b.z - a.z) * k) / n;
          if (Math.abs(x - g.x) < gw - r.width / 2 && Math.abs(z - g.z) < gl - r.width / 2) return true;
        }
        return false;
      }),
    );
    expect(through?.id, `no street runs through green ${g.id}`).toBeUndefined();
  }
}

/** Every file and collection in the repo must have exactly one lot. */
export function expectEveryNodeHasALot(layout: LayoutModel, repo: RepoModel): void {
  const expected: string[] = [];
  const walk = (f: FolderNode) => {
    for (const c of f.children) {
      if (c.kind === "file" || c.synthetic) expected.push(c.id);
      else walk(c);
    }
  };
  walk(repo.root);
  expect(layout.lots.map((l) => l.fileId).sort()).toEqual(expected.sort());
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;
