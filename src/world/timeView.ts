import type { HistoryModel, LotLayout } from "@/types";
import { growthAt, isHotAt, isMossy } from "@/lib/history/timeline";
import type { TownEntry } from "./townIndex";

/** What the slider does to each house, per lot index: how grown it is, whether it is under repair, whether it is mossy. */
export interface TimeView {
  grow: Float32Array;
  hot: Uint8Array;
  mossy: Uint8Array;
}

/**
 * Pure: the same (history, time) always gives the same view, and nothing here touches the layout,
 * so scrubbing can never move a house. Houses the history does not mention stand throughout.
 * Collections stand in for many files, so they are never hidden or mossy.
 */
export function timeViewAt(history: HistoryModel, timeIndex: number, lots: readonly LotLayout[], entries: ReadonlyMap<string, TownEntry>): TimeView {
  const grow = new Float32Array(lots.length).fill(1);
  const hot = new Uint8Array(lots.length);
  const mossy = new Uint8Array(lots.length);
  lots.forEach((lot, i) => {
    const entry = entries.get(lot.fileId);
    if (!entry || entry.kind !== "file") return;
    grow[i] = growthAt(history, entry.path, timeIndex);
    if (grow[i] >= 1) {
      hot[i] = isHotAt(history, entry.path, timeIndex) ? 1 : 0;
      mossy[i] = isMossy(history, entry.path) ? 1 : 0;
    }
  });
  return { grow, hot, mossy };
}
