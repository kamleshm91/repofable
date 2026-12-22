"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useWorldStore } from "@/store/world";
import { searchTown } from "@/world/search";
import type { TownEntry } from "@/world/townIndex";

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);

/** Search as a centered command palette: "/" opens it, Esc closes it, arrows and Enter choose. */
export function CommandPalette({ entries }: { entries: Map<string, TownEntry> }) {
  const open = useWorldStore((s) => s.ui.palette);
  const nav = useWorldStore((s) => s.nav);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(() => (nav && open ? searchTown(entries, nav.districts.values(), query) : []), [entries, nav, query, open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useWorldStore.getState();
      if (e.key === "/" && !typing(e.target) && !st.ui.pause && !st.photo.on) {
        e.preventDefault();
        if (document.pointerLockElement) document.exitPointerLock();
        st.setUi({ palette: true });
      } else if (e.key === "Escape" && st.ui.palette) {
        e.stopImmediatePropagation(); // closes the palette only
        st.setUi({ palette: false });
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  useEffect(() => {
    if (open) {
      const id = setTimeout(() => {
        setQuery("");
        setActive(0);
        input.current?.focus();
      }, 0);
      return () => clearTimeout(id);
    }
  }, [open]);
  if (!open) return null;
  const close = () => useWorldStore.getState().setUi({ palette: false });
  const choose = (i: number) => {
    const r = results[i];
    if (!r) return;
    useWorldStore.getState().focusOn(r.target);
    close();
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="Search" data-testid="palette" className="absolute inset-0 z-40 flex items-start justify-center bg-slate-900/35 px-4 pt-[18vh]" onClick={close}>
      <div className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <input
          ref={input}
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls="palette-results"
          aria-label="Search files and folders"
          placeholder="Search files and folders…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(results.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter") choose(active);
          }}
          className="w-full border-b border-slate-200 px-4 py-3 text-base text-slate-900 outline-none placeholder:text-slate-500"
        />
        <ul id="palette-results" role="listbox" data-testid="palette-results" className="max-h-[50vh] overflow-auto">
          {query.trim() !== "" && results.length === 0 && <li className="px-4 py-3 text-sm text-slate-500">No matches</li>}
          {results.map((r, i) => (
            <li key={r.key} role="option" aria-selected={i === active}>
              <button type="button" onClick={() => choose(i)} onMouseEnter={() => setActive(i)} className={`block w-full px-4 py-2 text-left text-sm ${i === active ? "bg-emerald-50" : ""}`}>
                <span className="font-medium text-slate-900">
                  {r.kind === "folder" ? "📁 " : ""}
                  {r.label}
                </span>
                <span className="block truncate text-xs text-slate-500">{r.detail}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="border-t border-slate-100 px-4 py-1.5 text-[11px] text-slate-500">↑↓ choose · Enter go · Esc close</div>
      </div>
    </div>
  );
}
