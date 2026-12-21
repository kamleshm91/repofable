"use client";

import { useRef, useState } from "react";
import { useWorldStore } from "@/store/world";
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

/** Walk-mode HUD: controls help, a sound toggle (off by default) and, on touch screens, the joystick. */
export function WalkOverlay() {
  const [sound, setOn] = useState(false);
  // Rendered only after the town has loaded in the browser, so reading the media query here cannot mismatch server HTML.
  const [touch] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches);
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
        WASD walk · Shift run · Space jump · Q/E turn · F use door or book · V aerial · H wave · C sit · hold R look up · click to walk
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
      {touch && <TouchStick />}
    </>
  );
}
