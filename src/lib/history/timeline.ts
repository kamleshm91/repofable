import type { HistoryModel } from "@/types";

/** A file that is not in `firstSeen` existed before the window, so it is there from the first commit on. */
export function isBuilt(history: HistoryModel, path: string, timeIndex: number): boolean {
  const first = history.firstSeen[path];
  return first === undefined || first <= timeIndex;
}

/** How many commits a house has been standing for; undefined for houses that predate the window. */
export function ageAt(history: HistoryModel, path: string, timeIndex: number): number | undefined {
  const first = history.firstSeen[path];
  return first === undefined ? undefined : timeIndex - first;
}

/** Commits it takes a new house to grow from a sapling to full size. */
export const GROWTH_COMMITS = 4;

/** 0..1: how grown a house is at `timeIndex`. Houses that predate the window are always grown. */
export function growthAt(history: HistoryModel, path: string, timeIndex: number): number {
  const age = ageAt(history, path, timeIndex);
  if (age === undefined) return 1;
  if (age < 0) return 0;
  return Math.min(1, 0.25 + (0.75 * age) / GROWTH_COMMITS);
}

export const HOT_WINDOW = 10;
export const HOT_TOUCHES = 2;

/** High churn: changed at least twice in the last ten commits up to `timeIndex`. Shown as scaffolding. */
export function isHotAt(history: HistoryModel, path: string, timeIndex: number): boolean {
  const from = Math.max(0, timeIndex - HOT_WINDOW + 1);
  let n = 0;
  for (let i = from; i <= timeIndex; i++) {
    const c = history.commits[i];
    if (c && (c.modified.includes(path) || c.added.includes(path))) n++;
    if (n >= HOT_TOUCHES) return true;
  }
  return false;
}

/** Old and quiet: it stood before the window and no commit in the window touched it. Shown with moss. */
export function isMossy(history: HistoryModel, path: string): boolean {
  return history.fileStats[path] === undefined;
}
