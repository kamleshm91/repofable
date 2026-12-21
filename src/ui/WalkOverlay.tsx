"use client";

import { useEffect, useRef, useState } from "react";
import { useWorldStore } from "@/store/world";
import { districtChain } from "@/world/navigation";
import { walkState } from "@/world/walk/state";
import { touchInput } from "@/world/walk/input";
import { interact } from "@/world/walk/interactions";
import { setSound } from "@/world/walk/sound";

const RADIUS = 52;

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
        className="absolute bottom-24 left-6 z-20 h-32 w-32 touch-none rounded-full border-2 border-white bg-white/40 shadow-lg"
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
        <div ref={knob} className="absolute left-1/2 top-1/2 -ml-7 -mt-7 h-14 w-14 rounded-full bg-white shadow" />
      </div>
      <button
        className="absolute bottom-28 right-6 z-20 h-16 w-16 touch-none rounded-full border-2 border-white bg-white/70 text-sm font-semibold text-slate-900 shadow-lg"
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
    <div key={shown.key} data-testid="district-banner" className="pointer-events-none absolute left-1/2 top-20 z-20 -translate-x-1/2 rounded-2xl border-2 border-amber-400 bg-white/95 px-6 py-2 text-center shadow-lg">
      <div className="text-[10px] font-semibold uppercase tracking-widest text-amber-600">Entering</div>
      <div className="text-lg font-bold text-slate-900">{shown.label}</div>
      <div className="text-xs text-slate-500">{shown.path}</div>
    </div>
  );
}

/** Walk-mode HUD: controls help, a sound toggle (off by default) and, on touch screens, the joystick. */
export function WalkOverlay() {
  const [sound, setOn] = useState(false);
  // Rendered only after the town has loaded in the browser, so reading the media query here cannot mismatch server HTML.
  const [touch] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    const change = () => setLocked(!!document.pointerLockElement);
    document.addEventListener("pointerlockchange", change);
    return () => document.removeEventListener("pointerlockchange", change);
  }, []);
  const prompt = useWorldStore((s) => s.walk.prompt);
  const inside = useWorldStore((s) => s.walk.inside !== null);
  const aerial = useWorldStore((s) => s.walk.aerial);
  return (
    <>
      {prompt && (
        <button
          type="button"
          data-testid="walk-prompt"
          onClick={interact}
          className="absolute bottom-32 left-1/2 z-20 -translate-x-1/2 rounded-full border-2 border-amber-400 bg-white px-5 py-2 text-sm font-semibold text-slate-900 shadow-lg"
        >
          <kbd className="mr-2 rounded bg-slate-900 px-1.5 py-0.5 text-xs text-white">F</kbd>
          {prompt}
        </button>
      )}
      {!inside && (
        <button
          type="button"
          aria-pressed={aerial}
          onClick={() => useWorldStore.getState().setWalk({ aerial: !aerial })}
          className="absolute bottom-3 right-32 z-20 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 shadow"
        >
          {aerial ? "🚶 Ground view (V)" : "🦅 Aerial view (V)"}
        </button>
      )}
      <div className="pointer-events-none absolute bottom-16 left-1/2 z-10 hidden -translate-x-1/2 rounded-full bg-white px-4 py-1.5 text-xs text-slate-900 shadow sm:block">
        {locked ? "Mouse look on · Esc to release · " : "Click the scene to look with the mouse · "}WASD walk · Shift run · Space jump · wheel zoom · F use / sit · M map · V aerial · H wave · C sit down
      </div>
      <button
        className="absolute bottom-3 right-3 z-20 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 shadow"
        aria-pressed={sound}
        onClick={() => {
          setSound(!sound);
          setOn(!sound);
        }}
      >
        {sound ? "🔊 Sound on" : "🔇 Sound off"}
      </button>
      <DistrictBanner />
      {touch && <TouchStick />}
    </>
  );
}
