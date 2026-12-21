import type { DistrictLayout } from "@/types";
import type { FocusTarget } from "./navigation";
import type { TownEntry } from "./townIndex";

export interface SearchResult {
  key: string;
  label: string;
  detail: string;
  kind: "file" | "folder";
  target: FocusTarget;
}

export const MAX_RESULTS = 8;

/** Rank: exact name, name prefix, name contains, path contains. Ties go to the shorter path, then alphabetical, so results are stable. */
function rank(name: string, path: string, q: string): number {
  const n = name.toLowerCase();
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  if (n.includes(q)) return 2;
  if (path.toLowerCase().includes(q)) return 3;
  return -1;
}

/** Files and folders by name or path. Symbols join after Phase 6. */
export function searchTown(entries: ReadonlyMap<string, TownEntry>, districts: Iterable<DistrictLayout>, query: string, limit = MAX_RESULTS): SearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored: Array<{ score: number; result: SearchResult }> = [];
  for (const e of entries.values()) {
    const score = rank(e.name, e.path, q);
    if (score < 0) continue;
    scored.push({
      score,
      result: { key: e.id, label: e.name, detail: e.path, kind: "file", target: { kind: "building", id: e.id } },
    });
  }
  for (const d of districts) {
    if (d.level === 0) continue;
    const score = rank(d.label, d.path, q);
    // Folders rank just after files with the same match quality, since people mostly look for files.
    if (score < 0) continue;
    scored.push({ score: score + 0.5, result: { key: d.folderId, label: d.label, detail: `${d.path}/`, kind: "folder", target: { kind: "district", id: d.folderId } } });
  }
  scored.sort((a, b) => a.score - b.score || a.result.detail.length - b.result.detail.length || (a.result.detail < b.result.detail ? -1 : a.result.detail > b.result.detail ? 1 : 0));
  return scored.slice(0, limit).map((s) => s.result);
}
