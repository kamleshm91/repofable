"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useWorldStore } from "@/store/world";
import { breadcrumb, type FocusTarget } from "@/world/navigation";
import { searchTown } from "@/world/search";
import type { TownEntry } from "@/world/townIndex";

export function Breadcrumb() {
  const nav = useWorldStore((s) => s.nav);
  const focus = useWorldStore((s) => s.focus);
  const focusOn = useWorldStore((s) => s.focusOn);
  const goUp = useWorldStore((s) => s.goUp);
  if (!nav) return null;
  const crumbs = breadcrumb(nav, focus);
  return (
    <nav aria-label="Location" className="pointer-events-auto flex items-center gap-2 rounded-xl bg-white/90 px-3 py-1.5 text-sm text-slate-900 shadow">
      <button
        type="button"
        onClick={goUp}
        disabled={focus.kind === "town"}
        aria-label="Up one level"
        title="Up one level (Esc)"
        className="rounded-md px-2 py-0.5 text-slate-700 hover:bg-slate-100 disabled:opacity-30"
      >
        ↑
      </button>
      <ol className="flex flex-wrap items-center gap-1" data-testid="breadcrumb">
        {crumbs.map((crumb, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={i} className="flex items-center gap-1">
              {i > 0 && <span className="text-slate-400">/</span>}
              {last ? (
                <span aria-current="location" className="font-semibold text-slate-900">
                  {crumb.label}
                </span>
              ) : (
                <button type="button" onClick={() => focusOn(crumb.target)} className="rounded px-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900">
                  {crumb.label}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function SearchBox({ entries }: { entries: Map<string, TownEntry> }) {
  const nav = useWorldStore((s) => s.nav);
  const focusOn = useWorldStore((s) => s.focusOn);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(() => (nav ? searchTown(entries, nav.districts.values(), query) : []), [entries, nav, query]);
  const open = query.trim() !== "";

  const choose = (target: FocusTarget) => {
    focusOn(target);
    setQuery("");
    input.current?.blur();
  };

  // "/" jumps to search, as on most code sites.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT") {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="pointer-events-auto relative w-72">
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls="search-results"
        aria-label="Search files and folders"
        placeholder="Search files and folders  ( / )"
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
          } else if (e.key === "Enter" && results[active]) {
            choose(results[active].target);
          } else if (e.key === "Escape") {
            e.stopPropagation(); // clears the box; it must not also move the camera up
            setQuery("");
            input.current?.blur();
          }
        }}
        className="w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-sm text-slate-900 shadow outline-none placeholder:text-slate-600 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-300"
      />
      {open && (
        <ul id="search-results" role="listbox" data-testid="search-results" className="absolute mt-1 max-h-80 w-full overflow-auto rounded-xl bg-white shadow-lg">
          {results.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No matches</li>}
          {results.map((r, i) => (
            <li key={r.key} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault() /* keep focus so the click lands before blur */}
                onClick={() => choose(r.target)}
                className={`block w-full px-3 py-1.5 text-left text-sm ${i === active ? "bg-emerald-50" : ""} hover:bg-emerald-50`}
              >
                <span className="font-medium text-slate-900">{r.kind === "folder" ? "📁 " : ""}{r.label}</span>
                <span className="block truncate text-xs text-slate-500">{r.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Esc, last in line: the palette, photo mode, the pause menu and the map each close themselves first (capture phase, they stop the event).
 * What reaches here climbs one level (closes the code panel, leaves a district) and, with nothing left to close, opens the pause menu.
 */
export function useEscapeUp() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const s = useWorldStore.getState();
      if (s.focus.kind !== "town") s.goUp();
      else s.setUi({ pause: true });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
