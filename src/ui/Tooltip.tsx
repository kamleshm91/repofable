"use client";

import { useWorldStore } from "@/store/world";
import { describeEntry, type TownEntry } from "@/world/townIndex";

export function Tooltip({ entries }: { entries: Map<string, TownEntry> }) {
  const hoverId = useWorldStore((s) => s.hoverId);
  const pointer = useWorldStore((s) => s.pointer);
  const entry = hoverId ? entries.get(hoverId) : undefined;
  if (!entry) return null;
  const content = describeEntry(entry);
  return (
    <div
      role="tooltip"
      data-testid="tooltip"
      className="pointer-events-none fixed z-20 max-w-xs rounded-lg bg-slate-900/90 px-3 py-2 text-sm text-white shadow-lg"
      style={{ left: pointer.x + 14, top: pointer.y + 14 }}
    >
      <div className="font-semibold">{content.title}</div>
      {content.subtitle && <div className="break-all text-xs text-slate-300">{content.subtitle}</div>}
      {content.lines.map((line) => (
        <div key={line} className="text-xs text-slate-200">
          {line}
        </div>
      ))}
    </div>
  );
}
