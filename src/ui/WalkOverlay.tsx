"use client";

import { useEffect, useRef, useState } from "react";
import { useWorldStore } from "@/store/world";
import { districtChain } from "@/world/navigation";
import { walkState } from "@/world/walk/state";
import { touchInput } from "@/world/walk/input";
import { interact } from "@/world/walk/interactions";

const RADIUS = 44;

/** Virtual joystick for touch screens: the thumb offset becomes a unit-circle move vector. */
function TouchStick() {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const active = useRef<number | null>(null);

  const move = (e: React.PointerEvent) => {
    if (active.current !== e.pointerId || !base.current || !knob.current) return;
    const r = base.current.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const m = Math.hypot(dx, dy);
    if (m > RADIUS) {
      dx = (dx / m) * RADIUS;
      dy = (dy / m) * RADIUS;
    }
    knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
    touchInput.x = dx / RADIUS;
    touchInput.y = dy / RADIUS;
    touchInput.run = m > RADIUS * 0.95;
  };
  const end = () => {
    active.current = null;
    touchInput.x = touchInput.y = 0;
    touchInput.run = false;
    if (knob.current) knob.current.style.transform = "translate(0,0)";
  };

  return (
    <>
      <div
        ref={base}
        data-hud="stick"
        className="absolute bottom-6 left-6 z-20 h-28 w-28 touch-none rounded-full border-2 border-white bg-white/40 shadow-lg"
        onPointerDown={(e) => {
          active.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        aria-label="Move"
      >
        <div ref={knob} className="absolute left-1/2 top-1/2 -ml-6 -mt-6 h-12 w-12 rounded-full bg-white shadow" />
      </div>
      <button
        data-hud="jump"
        className="absolute bottom-6 right-6 z-20 h-14 w-14 touch-none rounded-full border-2 border-white bg-white/70 text-sm font-semibold text-slate-900 shadow-lg"
        onPointerDown={() => (touchInput.jump = true)}
        onPointerUp={() => (touchInput.jump = false)}
        onPointerCancel={() => (touchInput.jump = false)}
      >
        Jump
      </button>
    </>
  );
}

/** "Entering <folder>" banner: shows for a few seconds whenever the deepest district under the courier changes. */
function DistrictBanner() {
  const nav = useWorldStore((s) => s.nav);
  const [shown, setShown] = useState<{ label: string; path: string; key: number } | null>(null);
  useEffect(() => {
    if (!nav) return;
    let last = "";
    let hide: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const chain = districtChain(nav, walkState.x, walkState.z).filter((d) => d.level >= 1);
      const d = chain[chain.length - 1];
      const id = d?.folderId ?? "";
      if (id === last) return;
      last = id;
      clearTimeout(hide);
      if (!d) return setShown(null);
      setShown({ label: d.label, path: d.path, key: Date.now() });
      hide = setTimeout(() => setShown(null), 3200);
    };
    const timer = setInterval(tick, 250);
    return () => {
      clearInterval(timer);
      clearTimeout(hide);
    };
  }, [nav]);
  if (!shown) return null;
  return (
    <div key={shown.key} data-testid="district-banner" data-hud="banner" className="pointer-events-none absolute left-1/2 top-6 z-20 hidden sm:block -translate-x-1/2 rounded-2xl border-2 border-amber-400 bg-white/95 px-6 py-2 text-center shadow-lg">
      <div className="text-[10px] font-semibold uppercase tracking-widest text-amber-600">Entering</div>
      <div className="text-lg font-bold text-slate-900">{shown.label}</div>
      <div className="text-xs text-slate-500">{shown.path}</div>
    </div>
  );
}

/** Walk-mode extras: the interaction prompt near the character, the district banner and, on touch screens, the joystick. Everything else lives in the pause menu. */
export function WalkOverlay() {
  // Rendered only after the town has loaded in the browser, so reading the media query here cannot mismatch server HTML.
  const [touch] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches);
  const prompt = useWorldStore((s) => s.walk.prompt);
  const photo = useWorldStore((s) => s.photo.on);
  if (photo) return null;
  return (
    <>
      {prompt && (
        <button
          type="button"
          data-hud="prompt"
          data-hud-exempt="center"
          data-testid="walk-prompt"
          onClick={interact}
          style={{ bottom: touch ? "24%" : "max(24px, 14%)" }}
          className="absolute left-1/2 z-20 -translate-x-1/2 rounded-full border-2 border-amber-400 bg-white px-4 py-1.5 text-sm font-semibold text-slate-900 shadow-lg"
        >
          <kbd className="mr-2 rounded bg-slate-900 px-1.5 py-0.5 text-xs text-white">F</kbd>
          {prompt}
        </button>
      )}
      <DistrictBanner />
      {touch && <TouchStick />}
    </>
  );
}
