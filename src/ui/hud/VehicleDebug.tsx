"use client";

import { useEffect, useState } from "react";
import { vehicleDebug } from "@/world/walk/vehicles/Fleet";

/** F3 overlay: vehicle counts per chunk and each vehicle's state (brief: V1 debug overlay). Hidden until F3 is pressed. */
export function VehicleDebug({ walk }: { walk: boolean }) {
  const [open, setOpen] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === "F3") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => tick((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, [open]);
  if (!walk || !open) return null;
  const d = vehicleDebug;
  const chunks = Object.entries(d.perChunk).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  return (
    <div data-testid="vehicle-debug" className="pointer-events-none fixed left-6 top-24 z-30 max-h-[70vh] w-80 overflow-hidden rounded-lg bg-black/70 p-3 font-mono text-[11px] leading-tight text-white">
      <div className="mb-1 font-bold">Vehicles (F3)</div>
      <div>planned {d.planned} moving, {d.parkedPlanned} parked</div>
      <div>
        active {d.active} moving, {d.parkedActive} parked, in view {d.inView}
      </div>
      <div>
        ring {Math.round(d.simRadius)}, rigs made {d.created}, released {d.disposed}, pooled {d.pooled}
      </div>
      <div className="mt-2 font-bold">per chunk (cx,cz: moving / parked)</div>
      {chunks.slice(0, 12).map(([k, v]) => (
        <div key={k}>
          {k}: {v.active} / {v.parked}
        </div>
      ))}
      <div className="mt-2 font-bold">nearest</div>
      {d.list.slice(0, 10).map((v) => (
        <div key={v.id}>
          {v.kind} {v.state} v{v.v} @{v.x},{v.z} d{v.d}
        </div>
      ))}
    </div>
  );
}
