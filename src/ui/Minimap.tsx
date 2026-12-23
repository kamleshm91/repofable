"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { LayoutModel } from "@/types";
import { useWorldStore } from "@/store/world";
import { streetNames } from "@/world/addresses";
import { nearestPois } from "@/world/mapPois";
import { keepRoute, route } from "@/world/mapRoute";
import { townStreets } from "@/world/streetNetwork";
import { townDoorPaths } from "@/world/doorPaths";
import { world } from "@/world/walk/interactions";
import { mapInfo } from "@/world/walk/mapInfo";
import { clearMarker, marker } from "@/world/walk/marker";
import { walkState } from "@/world/walk/state";
import { drawGround, drawPin, drawPoi, drawPlayer, drawRoute, streetBoxes, toScreen, type MapView, type TownMapData } from "./map/drawMap";

const SIZE = 112;
/** Metres from the courier to the minimap's rim. */
const RADIUS_M = 70;

/** Where the courier is on the town map: at the door they came in by while inside a building. */
export function courierOnMap(): { x: number; z: number; yaw: number } {
  return world.stage ? world.outside : { x: walkState.x, z: walkState.z, yaw: walkState.yaw };
}

/**
 * Top-right radar (D-101): centred on the courier and turned with them, so ahead is always up, like a game's minimap. It shows the streets,
 * houses and places around them, and the route to the marker in purple; a marker beyond the rim sits on the rim in its direction. Below it,
 * the distance to the marker, or the nearest place.
 */
export function Minimap({ layout }: { layout: LayoutModel }) {
  const photo = useWorldStore((st) => st.photo.on);
  const ref = useRef<HTMLCanvasElement>(null);
  const [info, setInfo] = useState<{ text: string; route: boolean } | null>(null);
  const streets = useMemo(() => townStreets(layout), [layout]);
  const boxes = useMemo(() => streetBoxes(streets), [streets]);
  const doorPaths = useMemo(() => townDoorPaths(layout), [layout]);
  const names = useMemo(() => streetNames(layout), [layout]);

  // The route keeper: always on in walk mode (photo mode included), whether or not the minimap is drawn.
  useEffect(() => {
    const id = window.setInterval(() => {
      const p = courierOnMap();
      const target = marker.x !== null && marker.z !== null ? { x: marker.x, z: marker.z } : null;
      const st = keepRoute(mapInfo.graph, p, target, mapInfo.leg);
      if (st === "arrived") clearMarker();
      if (st === "route") setInfo({ text: `${Math.round(route.length)} m · ${marker.label}`, route: true });
      else {
        const near = nearestPois(mapInfo.pois, p.x, p.z, 1, 30)[0];
        setInfo(near ? { text: near.label, route: false } : null);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = SIZE * dpr;
    cv.height = SIZE * dpr;
    const draw = () => {
      const data: TownMapData = { layout, streets, boxes, names, island: mapInfo.island, market: mapInfo.market, squares: mapInfo.squares, pois: mapInfo.pois, doorPaths };
      const p = courierOnMap();
      const v: MapView = { cx: p.x, cz: p.z, s: SIZE / 2 / RADIUS_M, rot: p.yaw, w: SIZE, h: SIZE };
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.save();
      ctx.beginPath();
      ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, Math.PI * 2);
      ctx.clip();
      drawGround(ctx, v, data, layout.landmarks.find((l) => l.kind === "town_hall")?.refId);
      if (route.points.length > 1) drawRoute(ctx, v, route.points, 4, !route.byRoad);
      // Places as small icons, every kind (the radar is close in).
      // Market stalls stay off the radar: the market's own icon stands for them.
      for (const poi of data.pois) {
        if (poi.kind === "stall") continue;
        const [x, y] = toScreen(v, poi.x, poi.z);
        if (Math.hypot(x - SIZE / 2, y - SIZE / 2) > SIZE / 2 - 6) continue;
        drawPoi(ctx, x, y, poi.kind, 4.5);
      }
      if (marker.x !== null && marker.z !== null) {
        let [x, y] = toScreen(v, marker.x, marker.z);
        const dx = x - SIZE / 2;
        const dy = y - SIZE / 2;
        const d = Math.hypot(dx, dy);
        const rim = SIZE / 2 - 9;
        if (d > rim) {
          x = SIZE / 2 + (dx / d) * rim;
          y = SIZE / 2 + (dy / d) * rim + 6;
        }
        drawPin(ctx, x, y, 4.5);
      }
      drawPlayer(ctx, SIZE / 2, SIZE / 2, 0, 7);
      ctx.restore();
      // North on the rim, turning as the courier turns.
      const [nx, ny] = toScreen(v, p.x, p.z - RADIUS_M);
      const ang = Math.atan2(ny - SIZE / 2, nx - SIZE / 2);
      const r = SIZE / 2 - 8;
      const cx = SIZE / 2 + Math.cos(ang) * r;
      const cy = SIZE / 2 + Math.sin(ang) * r;
      ctx.fillStyle = "rgba(15,23,42,0.85)";
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "800 9px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("N", cx, cy + 0.5);
    };
    draw();
    const id = window.setInterval(draw, 100);
    return () => window.clearInterval(id);
  }, [layout, streets, boxes, doorPaths, names, photo]);

  if (photo) return null;
  return (
    <>
      <button
        type="button"
        data-hud="minimap"
        data-testid="minimap"
        aria-label="Open town map (M)"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => window.dispatchEvent(new CustomEvent("repofable:map"))}
        style={{ right: 24, top: 24 }}
        className="pointer-events-auto absolute z-20 h-[88px] w-[88px] overflow-hidden rounded-full border-[3px] border-white bg-white/80 p-0 shadow-lg sm:h-28 sm:w-28"
      >
        <canvas ref={ref} role="img" aria-label="Minimap" style={{ width: "100%", height: "100%" }} />
      </button>
      {info && (
        <div
          data-hud="route"
          data-testid="route-info"
          style={{ right: 24 }}
          className={`pointer-events-none absolute top-[120px] z-20 max-w-[180px] truncate rounded-full px-2.5 py-1 text-[11px] font-semibold shadow sm:top-[144px] ${info.route ? "bg-purple-600 text-white" : "bg-white/85 text-slate-800"}`}
        >
          {info.route ? "➜ " : "Near: "}
          {info.text}
        </div>
      )}
    </>
  );
}
