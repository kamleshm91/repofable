"use client";

import { useEffect, useRef, useState } from "react";

const SHORTCUTS: Array<[string, string]> = [
  ["Drag", "Pan the map"],
  ["Right-drag", "Rotate the view"],
  ["Scroll", "Zoom toward the cursor"],
  ["Click", "A district goes one level deeper; a house opens its code and inside"],
  ["Double-click", "Jump straight to the deepest district"],
  ["/", "Search files and folders"],
  ["Esc", "Climb up one level"],
  ["?", "Show or hide this help"],
];

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);

/** Press `?` for the controls. Esc closes it first, without also climbing a level. */
export function ShortcutsOverlay() {
  const [open, setOpen] = useState(false);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "?" && !typing(e.target)) {
        setOpen((o) => !o);
      } else if (e.key === "Escape" && open) {
        e.stopImmediatePropagation();
        setOpen(false);
      }
    };
    // Capture phase, so this runs before the Esc-climbs-a-level listener.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);
  useEffect(() => {
    if (open) close.current?.focus();
  }, [open]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Show keyboard shortcuts" className="pointer-events-auto absolute right-4 top-14 z-10 hidden h-7 w-7 rounded-full bg-white/80 text-sm font-semibold text-slate-600 hover:bg-white md:block">
        ?
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Controls" className="absolute inset-0 z-40 grid place-items-center bg-slate-900/40 p-4" onClick={() => setOpen(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Controls</h2>
              <button ref={close} type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded px-2 text-lg text-slate-500 hover:bg-slate-100">
                ✕
              </button>
            </div>
            <dl className="space-y-2 text-sm">
              {SHORTCUTS.map(([key, what]) => (
                <div key={key} className="flex gap-3">
                  <dt className="w-28 shrink-0 font-mono text-xs font-semibold text-slate-800">{key}</dt>
                  <dd className="text-slate-600">{what}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </>
  );
}
