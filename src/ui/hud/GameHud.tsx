"use client";

import { useEffect, useState } from "react";
import { useWorldStore } from "@/store/world";
import { breadcrumb, districtChain } from "@/world/navigation";
import { bearingTo, clearMarker, marker } from "@/world/walk/marker";
import { walkState } from "@/world/walk/state";

/*
 * The default screen (D-059): a location chip top-left, the minimap top-right (its own component), a discreet waypoint arrow on the
 * screen edge, the interaction prompt near the character, and a control hint for the first 10 seconds. Everything else is in the pause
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

/** Arrow on the screen edge pointing at the map marker, with the distance. Hidden while the marker is on screen near the middle. */
function Waypoint() {
  const [s, setS] = useState<{ x: number; y: number; rot: number; dist: number } | null>(null);
  useEffect(() => {
    const id = setInterval(() => {
      if (marker.x === null || marker.z === null) return setS((p) => (p ? null : p));
      const b = bearingTo(walkState.x, walkState.z, walkState.yaw, marker.x, marker.z);
      const dist = Math.hypot(marker.x - walkState.x, marker.z - walkState.z);
      if (dist < 6) {
        clearMarker(); // arrived
        return setS(null);
      }
      const w = window.innerWidth;
      const h = window.innerHeight;
      // point on the screen-edge rectangle in the direction of the bearing (0 = up = straight ahead)
      const dx = Math.sin(b);
      const dy = -Math.cos(b);
      const ex = w / 2 - HUD_MARGIN - 28;
      const ey = h / 2 - HUD_MARGIN - 28;
      const t = Math.min(Math.abs(dx) > 1e-6 ? ex / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-6 ? ey / Math.abs(dy) : Infinity);
      // keep clear of the chip and the minimap in the top corners
      const y = Math.max(HUD_MARGIN + 150, h / 2 + dy * t);
      setS({ x: w / 2 + dx * t, y: Math.min(y, h - HUD_MARGIN - 56), rot: b, dist });
    }, 100);
    return () => clearInterval(id);
  }, []);
  if (!s) return null;
  return (
    <button
      type="button"
      data-hud="waypoint"
      data-testid="waypoint"
      onClick={clearMarker}
      title="Clear marker"
      style={{ left: s.x - 28, top: s.y - 28 }}
      className="pointer-events-auto absolute z-20 flex h-14 w-14 flex-col items-center justify-center rounded-full bg-amber-400/90 text-[10px] font-bold text-slate-900 shadow"
    >
      <span style={{ transform: `rotate(${s.rot}rad)` }} className="text-lg leading-none">
        ▲
      </span>
      {Math.round(s.dist)} m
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
      {walk && <Waypoint />}
      <ControlHint walk={walk} />
    </div>
  );
}
