"use client";

import { useEffect, useRef } from "react";
import type { LayoutModel } from "@/types";
import { useWorldStore } from "@/store/world";
import { marker } from "@/world/walk/marker";
import { walkState } from "@/world/walk/state";

const SIZE = 112;

/** Top-right map: districts, houses as dots, landmarks and the player. Drawn at 10 fps from the layout, never from the 3D scene. */
export function Minimap({ layout }: { layout: LayoutModel }) {
  const photo = useWorldStore((st) => st.photo.on);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = SIZE * dpr;
    cv.height = SIZE * dpr;
    ctx.scale(dpr, dpr);
    const { width, depth } = layout.bounds;
    const k = (SIZE - 12) / Math.max(width, depth);
    const sx = (x: number) => SIZE / 2 + x * k;
    const sz = (z: number) => SIZE / 2 + z * k;

    // The static part (districts, houses, landmarks) is drawn once to an offscreen canvas.
    const base = document.createElement("canvas");
    base.width = SIZE;
    base.height = SIZE;
    const b = base.getContext("2d")!;
    b.fillStyle = "#bfe6ff";
    b.fillRect(0, 0, SIZE, SIZE);
    b.fillStyle = "#9ad66b";
    b.fillRect(sx(-width / 2), sz(-depth / 2), width * k, depth * k);
    for (const d of layout.districts) {
      if (d.level === 0) continue;
      b.fillStyle = "rgba(255,255,255,0.18)";
      b.fillRect(sx(d.x - d.width / 2), sz(d.z - d.length / 2), d.width * k, d.length * k);
    }
    b.fillStyle = "#8f5e3c";
    for (const l of layout.lots) b.fillRect(sx(l.x) - 0.6, sz(l.z) - 0.6, Math.max(1.2, l.width * k), Math.max(1.2, l.length * k));
    for (const m of layout.landmarks) {
      b.fillStyle = m.kind === "town_hall" ? "#e0402c" : "#2f78e0";
      b.beginPath();
      b.arc(sx(m.x), sz(m.z), m.kind === "town_hall" ? 3.5 : 2.5, 0, Math.PI * 2);
      b.fill();
    }

    const id = window.setInterval(() => {
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.drawImage(base, 0, 0);
      if (marker.x !== null && marker.z !== null) {
        ctx.fillStyle = "#ffd23f";
        ctx.strokeStyle = "#7a5a00";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(sx(marker.x), sz(marker.z) - 4, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      const px = sx(walkState.x);
      const pz = sz(walkState.z);
      ctx.save();
      ctx.translate(px, pz);
      ctx.rotate(-walkState.yaw);
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#1f2937";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(4.5, 5);
      ctx.lineTo(0, 2.5);
      ctx.lineTo(-4.5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      // north is up; the arrow shows the heading
      ctx.fillStyle = "rgba(15,23,42,0.85)";
      ctx.font = "bold 10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("N", SIZE / 2, 11);
    }, 100);
    return () => window.clearInterval(id);
  }, [layout]);

  if (photo) return null;
  return (
    <button
      type="button"
      data-hud="minimap"
      data-testid="minimap"
      aria-label="Open town map (M)"
      onClick={() => window.dispatchEvent(new CustomEvent("repofable:map"))}
      style={{ right: 24, top: 24 }}
      className="pointer-events-auto absolute z-20 h-[88px] w-[88px] overflow-hidden rounded-full border-2 border-white bg-white/80 p-0 shadow-lg sm:h-28 sm:w-28"
    >
      <canvas ref={ref} role="img" aria-label="Minimap" style={{ width: "100%", height: "100%" }} />
    </button>
  );
}
