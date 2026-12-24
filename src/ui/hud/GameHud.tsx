"use client";

import { useEffect, useState } from "react";
import { useWorldStore } from "@/store/world";
import { breadcrumb, districtChain } from "@/world/navigation";
import { walkState } from "@/world/walk/state";
import { CoinHud } from "./CoinHud";

/*
 * The default screen (D-059): a location chip top-left, the minimap top-right (its own component, which also shows the way to a map marker,
 * D-101), the interaction prompt near the character, and a control hint for the first 10 seconds. Everything else is in the pause
 * menu (Esc). Every element carries `data-hud`, which the Playwright layout test measures.
 */

export const HUD_MARGIN = 24; // px between a HUD element and the screen edge

/** Fades the HUD to a quiet level after a few idle seconds; any key or pointer move brings it back. */
export function useIdle(ms = 4000): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), ms);
    };
    wake();
    const ev = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
    ev.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    return () => {
      clearTimeout(t);
      ev.forEach((e) => window.removeEventListener(e, wake));
    };
  }, [ms]);
  return idle;
}

/** Where the courier is: the deepest folder under them in walk mode, the focus breadcrumb in the orbit view. */
function LocationChip({ walk }: { walk: boolean }) {
  const nav = useWorldStore((s) => s.nav);
  const focus = useWorldStore((s) => s.focus);
  const [label, setLabel] = useState("Market square");
  useEffect(() => {
    if (!nav || !walk) return;
    const tick = () => {
      const chain = districtChain(nav, walkState.x, walkState.z).filter((d) => d.level >= 1);
      setLabel(chain.length ? chain[chain.length - 1].path || chain[chain.length - 1].label : "Market square");
    };
    tick();
    const id = setInterval(tick, 300);
    return () => clearInterval(id);
  }, [nav, walk]);
  const text = walk ? label : nav ? (breadcrumb(nav, focus).at(-1)?.label ?? "Town") : "Town";
  return (
    <button
      type="button"
      data-hud="chip"
      data-testid="location-chip"
      onClick={() => useWorldStore.getState().setUi({ pause: true })}
      title="Menu (Esc)"
      style={{ left: HUD_MARGIN, top: HUD_MARGIN }}
      className="pointer-events-auto absolute z-20 flex h-9 max-w-[min(260px,60vw)] items-center gap-1.5 truncate rounded-full bg-white/85 px-3.5 text-xs font-semibold text-slate-900 shadow backdrop-blur"
    >
      <span aria-hidden>📍</span>
      <span className="truncate">{text}</span>
    </button>
  );
}

/** Controls for the first 10 seconds; after that only on request (the "?" key opens the pause menu on its controls page). */
function ControlHint({ walk }: { walk: boolean }) {
  const [show, setShow] = useState(true);
  const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  useEffect(() => {
    const id = setTimeout(() => setShow(false), 10_000);
    return () => clearTimeout(id);
  }, []);
  if (!show || touch) return null;
  return (
    <div data-hud="hint" data-testid="control-hint" style={{ left: HUD_MARGIN, bottom: HUD_MARGIN }} className="pointer-events-none absolute z-10 hidden max-w-[320px] rounded-xl bg-slate-900/75 px-3 py-2 text-[11px] leading-snug text-white sm:block">
      {walk ? "WASD move · Shift run · Space jump · F use · M map · P photo · / search · Esc menu" : "Drag pan · right-drag rotate · scroll zoom · / search · P photo · Esc menu"}
    </div>
  );
}

/** The whole default HUD. `walk` is true in the walkable world. */
export function GameHud({ walk }: { walk: boolean }) {
  const photo = useWorldStore((s) => s.photo.on);
  const idle = useIdle();
  if (photo) return null;
  return (
    <div data-testid="hud" className={`transition-opacity duration-700 ${idle ? "opacity-40" : "opacity-100"}`}>
      <LocationChip walk={walk} />
      {walk && <CoinHud top={HUD_MARGIN + 44} left={HUD_MARGIN} />}
      <ControlHint walk={walk} />
    </div>
  );
}
