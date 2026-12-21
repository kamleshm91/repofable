import type { DistrictLayout, LayoutModel, ZoomLevel } from "@/types";

/** Where the user is looking. Rooms arrive with interiors in Phase 7. */
export type FocusTarget =
  | { kind: "town" }
  | { kind: "district"; id: string }
  | { kind: "building"; id: string }
  /** `id` is the symbol id (or `{fileId}#open`), `fileId` the building it is in. */
  | { kind: "room"; id: string; fileId: string };

export const TOWN: FocusTarget = { kind: "town" };

export interface Crumb {
  label: string;
  target: FocusTarget;
}

/** Lookup tables for navigation. Built once per layout; everything else is derived from them. */
export interface TownNav {
  rootLabel: string;
  root: DistrictLayout;
  districts: Map<string, DistrictLayout>;
  /** District id to its parent district id; `null` for top-level districts (their parent is the town). */
  parents: Map<string, string | null>;
  /** File (lot) id to the id of the district it stands in. */
  lotDistrict: Map<string, string>;
  lots: Map<string, LayoutModel["lots"][number]>;
}

export function buildNav(layout: LayoutModel, rootLabel: string): TownNav | null {
  const root = layout.districts.find((d) => d.level === 0);
  if (!root) return null;
  const byPath = new Map(layout.districts.map((d) => [d.path, d]));
  const districts = new Map<string, DistrictLayout>();
  const parents = new Map<string, string | null>();
  for (const d of layout.districts) {
    if (d.level === 0) continue;
    districts.set(d.folderId, d);
    const cut = d.path.lastIndexOf("/");
    const parent = cut < 0 ? undefined : byPath.get(d.path.slice(0, cut));
    parents.set(d.folderId, parent && parent.level >= 1 ? parent.folderId : null);
  }
  const lotDistrict = new Map<string, string>();
  const lots = new Map<string, LayoutModel["lots"][number]>();
  for (const lot of layout.lots) {
    lots.set(lot.fileId, lot);
    // Lots of the root folder belong to the town itself, which is not a focusable district.
    if (districts.has(lot.folderId)) lotDistrict.set(lot.fileId, lot.folderId);
  }
  return { rootLabel, root, districts, parents, lotDistrict, lots };
}

export function isValidTarget(nav: TownNav, t: FocusTarget): boolean {
  if (t.kind === "town") return true;
  if (t.kind === "district") return nav.districts.has(t.id);
  if (t.kind === "building") return nav.lots.has(t.id);
  return nav.lots.has(t.fileId) && t.id.startsWith(`${t.fileId}#`);
}

/** The building a focus is in or at, if any. */
export function fileOf(t: FocusTarget): string | null {
  return t.kind === "building" ? t.id : t.kind === "room" ? t.fileId : null;
}

export function zoomLevelOf(t: FocusTarget): ZoomLevel {
  return t.kind;
}

/** Selected symbol implied by a focus: only a room selects one. */
export function selectedSymbolOf(t: FocusTarget): string | null {
  return t.kind === "room" ? t.id : null;
}

export function focusIdOf(t: FocusTarget): string | null {
  return t.kind === "town" ? null : t.id;
}

/** One level up: building to its district, district to its parent, top-level district to the town. */
export function parentOf(nav: TownNav, t: FocusTarget): FocusTarget {
  if (t.kind === "town") return TOWN;
  if (t.kind === "room") return { kind: "building", id: t.fileId };
  if (t.kind === "building") {
    const d = nav.lotDistrict.get(t.id);
    return d ? { kind: "district", id: d } : TOWN;
  }
  const parent = nav.parents.get(t.id);
  return parent ? { kind: "district", id: parent } : TOWN;
}

/** Ids of the districts from top-level down to `id`. */
export function districtPath(nav: TownNav, id: string): string[] {
  const path: string[] = [];
  let current: string | null | undefined = id;
  // The guard cannot trigger on a valid tree; it only stops a corrupt parent map from looping.
  for (let i = 0; current && i < 64; i++) {
    path.push(current);
    current = nav.parents.get(current);
  }
  return path.reverse();
}

/** Districts containing a point, from top-level down. A district's rectangle includes its nested districts. */
export function districtChain(nav: TownNav, x: number, z: number): DistrictLayout[] {
  const inside = [...nav.districts.values()].filter((d) => Math.abs(x - d.x) <= d.width / 2 && Math.abs(z - d.z) <= d.length / 2);
  return inside.sort((a, b) => a.level - b.level);
}

/** The focus's own district path: the focused district, or the district of the focused building. */
function focusDistrictPath(nav: TownNav, focus: FocusTarget): string[] {
  if (focus.kind === "district") return districtPath(nav, focus.id);
  const file = fileOf(focus);
  if (file) {
    const d = nav.lotDistrict.get(file);
    return d ? districtPath(nav, d) : [];
  }
  return [];
}

/**
 * What a click on bare ground should focus: one level deeper than the current focus, toward the clicked point.
 * Clicking outside the focus first moves to the nearest enclosing level that contains the point.
 */
export function nextDistrictToward(nav: TownNav, focus: FocusTarget, x: number, z: number): FocusTarget | null {
  const chain = districtChain(nav, x, z);
  if (chain.length === 0) return null;
  const current = focusDistrictPath(nav, focus);
  let common = 0;
  while (common < current.length && common < chain.length && chain[common].folderId === current[common]) common++;
  // Focused on a building: clicking ground inside its own district goes to that district's child, else stays put.
  const next = chain[Math.min(common, chain.length - 1)];
  if (focus.kind === "district" && next.folderId === focus.id) return null;
  return { kind: "district", id: next.folderId };
}

export function deepestDistrictAt(nav: TownNav, x: number, z: number): FocusTarget | null {
  const chain = districtChain(nav, x, z);
  const deepest = chain[chain.length - 1];
  return deepest ? { kind: "district", id: deepest.folderId } : null;
}

/** `{fileId}#Class.method@12` becomes `Class.method`. */
export function roomLabel(roomId: string): string {
  const name = roomId.slice(roomId.lastIndexOf("#") + 1).replace(/@\d+$/, "");
  return name === "(file)" || name === "open" ? "whole file" : name;
}

/** repo / folder / folder / file. Every crumb but the last is a jump target. */
export function breadcrumb(nav: TownNav, focus: FocusTarget): Crumb[] {
  const crumbs: Crumb[] = [{ label: nav.rootLabel, target: TOWN }];
  const ids = focus.kind === "district" ? districtPath(nav, focus.id) : focusDistrictPath(nav, focus);
  for (const id of ids) crumbs.push({ label: nav.districts.get(id)?.label ?? id, target: { kind: "district", id } });
  const file = fileOf(focus);
  if (file) {
    const target: FocusTarget = { kind: "building", id: file };
    crumbs.push({ label: file.slice(file.lastIndexOf("/") + 1), target });
  }
  if (focus.kind === "room") crumbs.push({ label: roomLabel(focus.id), target: focus });
  return crumbs;
}

/** The district a focus is about: the focused district, or the district a focused building stands in. `null` at town level. */
export function scopeOf(nav: TownNav, focus: FocusTarget): string | null {
  if (focus.kind === "district") return focus.id;
  const file = fileOf(focus);
  return file ? (nav.lotDistrict.get(file) ?? null) : null;
}

/** True when a lot stays fully visible under this focus; everything else is faded to cut clutter. */
export function isInFocus(nav: TownNav, focus: FocusTarget, fileId: string): boolean {
  const scope = scopeOf(nav, focus);
  if (focus.kind === "town" || scope === null) return true;
  const d = nav.lotDistrict.get(fileId);
  return d ? districtPath(nav, d).includes(scope) : false;
}

export function isDistrictInFocus(nav: TownNav, focus: FocusTarget, districtId: string): boolean {
  const scope = scopeOf(nav, focus);
  if (focus.kind === "town" || scope === null) return true;
  return districtPath(nav, districtId).includes(scope);
}

/** The focus as a URL value, so a shared link can restore it. Rooms fall back to their building. */
export function focusToParam(t: FocusTarget): string | null {
  if (t.kind === "district") return `d:${t.id}`;
  if (t.kind === "building") return `b:${t.id}`;
  if (t.kind === "room") return `b:${t.fileId}`;
  return null;
}

export function focusFromParam(value: string | null | undefined): FocusTarget | null {
  if (!value || value.length < 3) return null;
  const id = value.slice(2);
  if (value.startsWith("d:")) return { kind: "district", id };
  if (value.startsWith("b:")) return { kind: "building", id };
  return null;
}
