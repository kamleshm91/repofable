"use client";

import { useWorldStore } from "@/store/world";
import { SYMBOL_KIND_LABEL } from "@/lib/code/inspect";
import type { RoomLayout } from "@/world/interiorLayout";
import { describeEntry, type TownEntry } from "@/world/townIndex";

export function Tooltip({ entries }: { entries: Map<string, TownEntry> }) {
  const hoverId = useWorldStore((s) => s.hoverId);
  const pointer = useWorldStore((s) => s.pointer);
  const interior = useWorldStore((s) => s.interior);
  const room = hoverId ? interior?.rooms.find((r) => r.id === hoverId) : undefined;
  const entry = hoverId && !room ? entries.get(hoverId) : undefined;
  if (!entry && !room) return null;
  const content = room ? describeRoom(room) : describeEntry(entry!);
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

function describeRoom(room: RoomLayout) {
  const kind = room.kind === "open" ? "Open room" : SYMBOL_KIND_LABEL[room.kind];
  const lines = [`${kind} · lines ${room.startLine}–${room.endLine}`];
  if (room.signature) lines.push(room.signature);
  if (room.params.length > 0) lines.push(`Parameters: ${room.params.join(", ")}`);
  return { title: room.name === "Whole file" ? "Whole file" : room.name, subtitle: undefined as string | undefined, lines };
}
