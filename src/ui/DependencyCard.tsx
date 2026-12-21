"use client";

import { useWorldStore } from "@/store/world";
import { fileOf } from "@/world/navigation";
import type { TownEntry } from "@/world/townIndex";

const LIST_MAX = 8;

function Row({ ids, entries, tone, label }: { ids: readonly string[]; entries: Map<string, TownEntry>; tone: string; label: string }) {
  const focusOn = useWorldStore((s) => s.focusOn);
  return (
    <div>
      <div className={`text-xs font-semibold ${tone}`}>
        {label} ({ids.length})
      </div>
      {ids.length === 0 ? (
        <div className="text-xs text-slate-400">none inside this repository</div>
      ) : (
        <ul className="mt-0.5 space-y-0.5">
          {ids.slice(0, LIST_MAX).map((id) => (
            <li key={id}>
              <button type="button" onClick={() => focusOn({ kind: "building", id })} className="max-w-full truncate text-left text-xs text-slate-700 underline-offset-2 hover:underline">
                {entries.get(id)?.path ?? id}
              </button>
            </li>
          ))}
          {ids.length > LIST_MAX && <li className="text-xs text-slate-400">and {ids.length - LIST_MAX} more</li>}
        </ul>
      )}
    </div>
  );
}

/** What the selected file depends on and what depends on it. Appears once a deep scan has run. */
export function DependencyCard({ entries }: { entries: Map<string, TownEntry> }) {
  const deps = useWorldStore((s) => s.deps);
  const file = useWorldStore((s) => fileOf(s.focus));
  if (!deps || !file) return null;
  const links = deps.links.get(file) ?? { out: [], in: [] };
  return (
    <aside data-testid="dependency-card" aria-label="Dependencies" className="pointer-events-auto absolute bottom-12 left-4 z-10 hidden max-h-[40vh] w-72 space-y-2 overflow-auto rounded-xl bg-white/92 p-3 text-slate-900 shadow md:block">
      <Row ids={links.out} entries={entries} tone="text-blue-700" label="Imports" />
      <Row ids={links.in} entries={entries} tone="text-orange-700" label="Imported by" />
    </aside>
  );
}
