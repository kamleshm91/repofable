"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWorldStore } from "@/store/world";
import type { LayoutModel } from "@/types";
import { leaveBuilding, teleportTo, world } from "@/world/walk/interactions";
import { bearingTo, clearMarker, destinationFor, mapScale, marker, setMarker, type Destination } from "@/world/walk/marker";
import { walkState } from "@/world/walk/state";

const SIZE = 640;

/**
 * Full town map for walk mode (press M or the Map button). Click anywhere to drop a marker: a house sends you to its door, open ground to the nearest street.
 * The marker shows as a beam in the world and a pin on both maps; "Teleport" moves the courier there, or just walk toward the beam.
 */
export function MapOverlay({ layout }: { layout: LayoutModel }) {
  const [open, setOpen] = useState(false);
  const [dest, setDest] = useState<Destination | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hallId = useMemo(() => layout.landmarks.find((l) => l.kind === "town_hall")?.refId, [layout]);
  const scale = useMemo(() => mapScale(layout.bounds, SIZE), [layout]);

  const toggle = useCallback(() => {
    setOpen((o) => {
      // A captured mouse has no cursor: let go of it so the map can be clicked.
      if (!o && document.pointerLockElement) document.exitPointerLock();
      return !o;
    });
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
      if (e.code === "KeyM") toggle();
      if (e.code === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [toggle]);

  useEffect(() => {
    if (!open) return;
    const cv = canvas.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const { width, depth } = layout.bounds;
    const draw = () => {
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = "#bfe6ff";
      ctx.fillRect(0, 0, SIZE, SIZE);
      const [x0, z0] = scale.toPx(-width / 2, -depth / 2);
      ctx.fillStyle = "#9ad66b";
      ctx.fillRect(x0, z0, width * scale.k, depth * scale.k);
      for (const d of layout.districts) {
        if (d.level === 0) continue;
        const [dx, dz] = scale.toPx(d.x - d.width / 2, d.z - d.length / 2);
        ctx.strokeStyle = "rgba(255,255,255,0.55)";
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.lineWidth = 1;
        ctx.fillRect(dx, dz, d.width * scale.k, d.length * scale.k);
        ctx.strokeRect(dx, dz, d.width * scale.k, d.length * scale.k);
      }
      ctx.strokeStyle = "#d9c7a0";
      ctx.lineCap = "round";
      for (const r of layout.roads) {
        if (r.kind === "bridge") continue;
        ctx.lineWidth = Math.max(1.5, r.width * scale.k);
        ctx.beginPath();
        r.points.forEach((p, i) => {
          const [px, pz] = scale.toPx(p.x, p.z);
          if (i === 0) ctx.moveTo(px, pz);
          else ctx.lineTo(px, pz);
        });
        ctx.stroke();
      }
      ctx.fillStyle = "#8f5e3c";
      for (const l of layout.lots) {
        const [px, pz] = scale.toPx(l.x - l.width / 2, l.z - l.length / 2);
        ctx.fillRect(px, pz, Math.max(2, l.width * scale.k), Math.max(2, l.length * scale.k));
      }
      // Folder names, for the districts big enough to hold them.
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(20,40,20,0.85)";
      for (const d of layout.districts) {
        if (d.level !== 1 || d.width * scale.k < 70) continue;
        const [px, pz] = scale.toPx(d.x, d.z - d.length / 2);
        ctx.fillText(d.label, px, pz + 13, d.width * scale.k - 6);
      }
      for (const m of layout.landmarks) {
        const [px, pz] = scale.toPx(m.x, m.z);
        ctx.fillStyle = m.kind === "town_hall" ? "#e0402c" : "#2f78e0";
        ctx.beginPath();
        ctx.arc(px, pz, m.kind === "town_hall" ? 6 : 5, 0, Math.PI * 2);
        ctx.fill();
      }
      if (marker.x !== null && marker.z !== null) {
        const [px, pz] = scale.toPx(marker.x, marker.z);
        ctx.fillStyle = "#ffd23f";
        ctx.strokeStyle = "#7a5a00";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, pz - 10, 7, 0, Math.PI * 2);
        ctx.moveTo(px - 5, pz - 6);
        ctx.lineTo(px, pz);
        ctx.lineTo(px + 5, pz - 6);
        ctx.fill();
        ctx.stroke();
      }
      const [px, pz] = scale.toPx(walkState.x, walkState.z);
      ctx.save();
      ctx.translate(px, pz);
      ctx.rotate(-walkState.yaw);
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = "#1f2937";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(7, 8);
      ctx.lineTo(0, 4);
      ctx.lineTo(-7, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    draw();
    const id = window.setInterval(draw, 150);
    return () => window.clearInterval(id);
  }, [open, layout, scale]);

  const pick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const [x, z] = scale.toWorld(((e.clientX - r.left) / r.width) * SIZE, ((e.clientY - r.top) / r.height) * SIZE);
    const d = destinationFor(layout, x, z, (id) => world.names.get(id) ?? id, hallId);
    setDest(d);
    setMarker(d.x, d.z, d.label, d.yaw);
  };

  const go = () => {
    if (!dest) return;
    if (useWorldStore.getState().walk.inside) leaveBuilding();
    teleportTo(dest.x, dest.z, dest.yaw);
    clearMarker();
    setDest(null);
    setOpen(false);
  };

  return (
    <>
      <button type="button" onClick={toggle} className="absolute right-3 top-[200px] z-20 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 shadow">
        🗺 Map (M)
      </button>
      {open && (
        <div data-testid="map-overlay" className="absolute inset-0 z-30 flex items-center justify-center bg-slate-900/50 p-4" onClick={() => setOpen(false)}>
          <div className="max-h-full overflow-auto rounded-2xl bg-white p-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <canvas ref={canvas} width={SIZE} height={SIZE} onClick={pick} aria-label="Town map: click to set a marker" className="block h-auto w-[min(80vh,90vw)] cursor-crosshair rounded-xl border-2 border-slate-200" />
            <div className="mt-2 flex items-center gap-2 text-sm text-slate-900">
              <span className="min-w-0 flex-1 truncate">{dest ? `📍 ${dest.label}` : "Click the map to set a marker"}</span>
              <button type="button" disabled={!dest} onClick={go} className="rounded-full bg-amber-400 px-4 py-1.5 font-semibold disabled:opacity-40">
                Teleport here
              </button>
              <button type="button" onClick={() => setOpen(false)} className="rounded-full border border-slate-300 px-3 py-1.5">
                {dest ? "Walk there" : "Close"}
              </button>
              {dest && (
                <button
                  type="button"
                  onClick={() => {
                    clearMarker();
                    setDest(null);
                  }}
                  className="rounded-full border border-slate-300 px-3 py-1.5"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      <MarkerChip />
    </>
  );
}

/** A small chip under the minimap while a marker is set: arrow toward it, distance, name; click to clear. */
function MarkerChip() {
  const [info, setInfo] = useState<{ label: string; dist: number; bearing: number } | null>(null);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (marker.x === null || marker.z === null) return setInfo((i) => (i ? null : i));
      const dist = Math.round(Math.hypot(marker.x - walkState.x, marker.z - walkState.z));
      if (dist < 6) {
        clearMarker();
        return setInfo(null);
      }
      setInfo({ label: marker.label, dist, bearing: bearingTo(walkState.x, walkState.z, walkState.yaw, marker.x, marker.z) });
    }, 200);
    return () => window.clearInterval(id);
  }, []);
  if (!info) return null;
  return (
    <button type="button" data-testid="marker-chip" onClick={clearMarker} title="Click to clear the marker" className="absolute right-3 top-[236px] z-20 flex items-center gap-2 rounded-full border-2 border-amber-400 bg-white px-3 py-1.5 text-xs text-slate-900 shadow">
      <span style={{ display: "inline-block", transform: `rotate(${info.bearing}rad)` }}>⬆</span>
      <span className="max-w-[120px] truncate">{info.label}</span>
      <span className="font-semibold">{info.dist} m</span>
    </button>
  );
}
