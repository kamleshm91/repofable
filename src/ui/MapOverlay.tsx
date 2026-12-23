"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWorldStore } from "@/store/world";
import type { LayoutModel } from "@/types";
import { streetNames } from "@/world/addresses";
import { POI_KINDS, POI_STYLE, compass, nearestPois, type MapPoi, type PoiKind } from "@/world/mapPois";
import { planRoute, route } from "@/world/mapRoute";
import { townStreets } from "@/world/streetNetwork";
import { townDoorPaths } from "@/world/doorPaths";
import { leaveBuilding, teleportTo, world } from "@/world/walk/interactions";
import { mapInfo } from "@/world/walk/mapInfo";
import { clearMarker, destinationFor, marker, setMarker, type Destination } from "@/world/walk/marker";
import { courierOnMap } from "./Minimap";
import { drawGround, drawLabels, drawPin, drawPlayer, drawRoute, panBy, scaleBar, streetBoxes, toScreen, toWorld, zoomAt, type MapView, type TownMapData } from "./map/drawMap";

/** Most a view zooms in: about a house filling a hand's width. */
const MAX_S = 10;
const KEY_PAN = 60;
const DRAG = 5;

type Hover = { x: number; y: number; title: string; sub?: string } | null;

/**
 * The full town map (D-101), like a game's pause map: opens on the courier (M, or a click on the minimap), zooms with the wheel, the
 * buttons, +/- or a pinch, and pans by dragging or with WASD and the arrows. Folder, street, place and house names come in as you zoom.
 * Click a place or a house to set the marker; the purple route to it is the shortest way along the streets, on this map and on the minimap.
 * Clicking the marker again clears it. Every icon is something that stands in the town (see mapPois).
 */
export function MapOverlay({ layout }: { layout: LayoutModel }) {
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  useEffect(() => {
    openRef.current = open;
  }, [open]);
  const [dest, setDest] = useState<(Destination & { poiId?: string; length?: number; byRoad?: boolean }) | null>(null);
  const [hover, setHover] = useState<Hover>(null);
  const [kinds, setKinds] = useState<Set<PoiKind>>(() => new Set(POI_KINDS));
  const [near, setNear] = useState<Array<MapPoi & { d: number }>>([]);
  const [bar, setBar] = useState({ metres: 50, px: 90 });
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<MapView | null>(null);
  const dirty = useRef(true);
  const destPoi = useRef<string | null>(null);
  const nearSig = useRef("");
  const shown = useRef<Array<{ poi: MapPoi; x: number; y: number; r: number }>>([]);
  const hallId = useMemo(() => layout.landmarks.find((l) => l.kind === "town_hall")?.refId, [layout]);
  const streets = useMemo(() => townStreets(layout), [layout]);
  const boxes = useMemo(() => streetBoxes(streets), [streets]);
  const doorPaths = useMemo(() => townDoorPaths(layout), [layout]);
  const names = useMemo(() => streetNames(layout), [layout]);
  const fileName = useCallback((id: string) => world.names.get(id) ?? id.split("/").pop() ?? id, []);

  /** Scale that shows the whole island. */
  const fitScale = useCallback((w: number, h: number) => {
    const isl = mapInfo.island ?? { width: layout.bounds.width + 40, depth: layout.bounds.depth + 40 };
    return Math.min(w / isl.width, h / isl.depth) * 0.94;
  }, [layout]);

  const toggle = useCallback(() => {
    const opening = !openRef.current;
    if (opening) {
      // A captured mouse has no cursor: let go of it so the map can be clicked.
      if (document.pointerLockElement) document.exitPointerLock();
      view.current = null;
      // Pick up a marker set before (or cleared on arrival).
      setDest((d) => {
        if (marker.x === null || marker.z === null) return null;
        if (d && d.x === marker.x && d.z === marker.z) return d;
        return { x: marker.x, z: marker.z, yaw: marker.yaw, label: marker.label };
      });
    }
    setOpen(opening);
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
      const st = useWorldStore.getState();
      if (e.code === "KeyM" && !st.ui.pause && !st.ui.palette && !st.photo.on) toggle();
    };
    // While the map is open it has the keyboard: Esc closes it (and goes no further, so it never also opens the pause menu), the movement
    // keys pan it and +/- zoom; nothing reaches the courier. M still closes it (the listener above).
    const capture = (e: KeyboardEvent) => {
      if (!openRef.current || e.code === "KeyM") return;
      e.stopImmediatePropagation();
      const v = view.current;
      if (e.code === "Escape") return setOpen(false);
      if (!v) return;
      const pan: Record<string, [number, number]> = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [1, 0], ArrowLeft: [1, 0], KeyD: [-1, 0], ArrowRight: [-1, 0] };
      const p = pan[e.code];
      if (p) view.current = panBy(v, p[0] * KEY_PAN, p[1] * KEY_PAN);
      else if (e.key === "+" || e.key === "=") view.current = zoomAt(v, v.w / 2, v.h / 2, 1.4, fitScale(v.w, v.h) * 0.8, MAX_S);
      else if (e.key === "-" || e.key === "_") view.current = zoomAt(v, v.w / 2, v.h / 2, 1 / 1.4, fitScale(v.w, v.h) * 0.8, MAX_S);
      else return;
      e.preventDefault();
      dirty.current = true;
    };
    const fromMinimap = () => toggle();
    window.addEventListener("keydown", key);
    window.addEventListener("keydown", capture, true);
    window.addEventListener("repofable:map", fromMinimap);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keydown", capture, true);
      window.removeEventListener("repofable:map", fromMinimap);
    };
  }, [toggle, fitScale]);

  // The drawing loop: the town redraws when the view changes, the courier, the route and the marker ten times a second.
  useEffect(() => {
    if (!open) return;
    const cv = canvas.current;
    const holder = box.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !holder || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = 0;
    let h = 0;
    const size = () => {
      w = holder.clientWidth;
      h = holder.clientHeight;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      const p = courierOnMap();
      const v = view.current;
      // Opens on the courier, a few streets across, as a game's pause map does.
      view.current = v ? { ...v, w, h } : { cx: p.x, cz: p.z, s: Math.max(fitScale(w, h), 2.2), rot: 0, w, h };
      dirty.current = true;
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(holder);
    let last = 0;
    let raf = 0;
    const base = document.createElement("canvas");
    let baseKey = "";
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      let v = view.current;
      if (!v || (!dirty.current && t - last < 100)) return;
      // The view's centre stays over the island, so a drag can never lose the town in open sea.
      const isl = mapInfo.island ?? { width: layout.bounds.width, depth: layout.bounds.depth };
      const cx = Math.max(-isl.width / 2, Math.min(isl.width / 2, v.cx));
      const cz = Math.max(-isl.depth / 2, Math.min(isl.depth / 2, v.cz));
      if (cx !== v.cx || cz !== v.cz) v = view.current = { ...v, cx, cz };
      dirty.current = false;
      last = t;
      const data: TownMapData = { layout, streets, boxes, names, island: mapInfo.island, market: mapInfo.market, squares: mapInfo.squares, pois: mapInfo.pois, doorPaths };
      // The ground (thousands of houses in a big town) is drawn once per view into its own canvas; each tick copies it.
      const key = `${v.cx},${v.cz},${v.s},${v.w},${v.h},${mapInfo.version}`;
      if (key !== baseKey) {
        baseKey = key;
        base.width = cv.width;
        base.height = cv.height;
        const b = base.getContext("2d")!;
        b.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawGround(b, v, data, hallId);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(base, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const pts = route.points.length > 1 ? route.points : [];
      if (pts.length) drawRoute(ctx, v, pts, Math.max(4, Math.min(9, 3 * v.s)), !route.byRoad);
      shown.current = drawLabels(ctx, v, data, { kinds, fileName, selected: destPoi.current });
      if (marker.x !== null && marker.z !== null) {
        const [mx, my] = toScreen(v, marker.x, marker.z);
        drawPin(ctx, mx, my, 9);
      }
      const p = courierOnMap();
      const [px, py] = toScreen(v, p.x, p.z);
      drawPlayer(ctx, px, py, v.rot - p.yaw, 11);
      const b = scaleBar(v.s);
      setBar((o) => (o.metres === b.metres && Math.abs(o.px - b.px) < 0.5 ? o : b));
      const list = nearestPois(mapInfo.pois, p.x, p.z, 8, Infinity, kinds);
      const sig = list.map((q) => `${q.id}:${Math.round(q.d)}`).join("|");
      if (sig !== nearSig.current) {
        nearSig.current = sig;
        setNear(list);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [open, layout, streets, boxes, doorPaths, names, hallId, kinds, fileName, fitScale]);

  useEffect(() => {
    destPoi.current = dest?.poiId ?? null;
    dirty.current = true;
  }, [dest]);

  /** Sets the marker at a place or a spot, and works out the way there so the panel can say how far it is. */
  const choose = useCallback(
    (x: number, z: number, poi?: MapPoi) => {
      const d = destinationFor(layout, x, z, fileName, hallId);
      const sq = mapInfo.market;
      if (poi?.kind === "stall" && sq) {
        // A market stall is reached on the square itself: in front of its counter, which faces the middle.
        const len = Math.hypot(sq.x - poi.x, sq.z - poi.z) || 1;
        d.x = poi.x + ((sq.x - poi.x) / len) * 3;
        d.z = poi.z + ((sq.z - poi.z) / len) * 3;
        d.yaw = Math.atan2(poi.x - d.x, poi.z - d.z) + Math.PI;
      }
      const label = poi ? poi.label : d.label;
      setMarker(d.x, d.z, label, d.yaw);
      const r = planRoute(mapInfo.graph, courierOnMap(), d, mapInfo.leg);
      route.points = r.points;
      route.length = r.length;
      route.byRoad = r.byRoad;
      route.target = { x: d.x, z: d.z };
      route.at = { ...courierOnMap() };
      setDest({ ...d, label, poiId: poi?.id, length: r.length, byRoad: r.byRoad });
      dirty.current = true;
    },
    [layout, fileName, hallId],
  );

  const clear = useCallback(() => {
    clearMarker();
    route.points = [];
    route.length = 0;
    setDest(null);
    dirty.current = true;
  }, []);

  /** What is under the pointer: an icon first, then a house, then the street. */
  const probe = useCallback(
    (sx: number, sy: number): { poi?: MapPoi; title: string; sub?: string; x: number; z: number; pin?: boolean } | null => {
      const v = view.current;
      if (!v) return null;
      if (marker.x !== null && marker.z !== null) {
        const [mx, my] = toScreen(v, marker.x, marker.z);
        if (Math.hypot(sx - mx, sy - (my - 15)) < 12) return { title: marker.label, sub: "Click to remove the marker", x: marker.x, z: marker.z, pin: true };
      }
      let best: { poi: MapPoi; d: number } | null = null;
      for (const s of shown.current) {
        const d = Math.hypot(s.x - sx, s.y - sy);
        if (d <= s.r + 3 && (!best || d < best.d)) best = { poi: s.poi, d };
      }
      if (best) return { poi: best.poi, title: best.poi.label, sub: POI_STYLE[best.poi.kind].name, x: best.poi.x, z: best.poi.z };
      const [x, z] = toWorld(v, sx, sy);
      const lot = layout.lots.find((l) => {
        const c = Math.cos(l.rotationY);
        const n = Math.sin(l.rotationY);
        const lx = (x - l.x) * c - (z - l.z) * n;
        const lz = (x - l.x) * n + (z - l.z) * c;
        return Math.abs(lx) <= l.width / 2 && Math.abs(lz) <= l.length / 2;
      });
      if (lot) return { title: fileName(lot.fileId), sub: world.addresses.get(lot.fileId) ?? lot.fileId, x, z };
      return null;
    },
    [layout, fileName],
  );

  // Pointer and wheel go to the map alone: the courier's camera listens on the window for canvas events, so they stop here.
  useEffect(() => {
    if (!open) return;
    const cv = canvas.current;
    if (!cv) return;
    const pts = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinch = 0;
    const local = (e: PointerEvent | WheelEvent): [number, number] => {
      const r = cv.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const minS = () => (view.current ? fitScale(view.current.w, view.current.h) * 0.8 : 0.1);
    const down = (e: PointerEvent) => {
      e.stopPropagation();
      cv.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    };
    const move = (e: PointerEvent) => {
      e.stopPropagation();
      const v = view.current;
      if (!v) return;
      const prev = pts.get(e.pointerId);
      if (!prev) {
        const [sx, sy] = local(e);
        const hit = probe(sx, sy);
        setHover(hit ? { x: Math.max(4, Math.min(sx + 14, v.w - 250)), y: sy + 14, title: hit.title, sub: hit.sub } : null);
        cv.style.cursor = hit ? "pointer" : "grab";
        return;
      }
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved += Math.hypot(dx, dy);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const r = cv.getBoundingClientRect();
        if (pinch > 0) view.current = zoomAt(v, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, d / pinch, minS(), MAX_S);
        pinch = d;
      } else if (moved > DRAG) {
        view.current = panBy(v, dx, dy);
        cv.style.cursor = "grabbing";
        setHover(null);
      }
      dirty.current = true;
    };
    const up = (e: PointerEvent) => {
      e.stopPropagation();
      const was = pts.size;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = 0;
      cv.style.cursor = "grab";
      if (was !== 1 || moved > DRAG) return;
      const [sx, sy] = local(e);
      const hit = probe(sx, sy);
      if (hit?.pin) return clear();
      if (hit?.poi) return choose(hit.poi.x, hit.poi.z, hit.poi);
      const v = view.current;
      if (!v) return;
      const [x, z] = toWorld(v, sx, sy);
      choose(x, z);
    };
    const wheel = (e: WheelEvent) => {
      e.stopPropagation();
      e.preventDefault();
      const v = view.current;
      if (!v) return;
      const [sx, sy] = local(e);
      view.current = zoomAt(v, sx, sy, Math.exp(-e.deltaY * 0.0018), minS(), MAX_S);
      dirty.current = true;
    };
    const leave = () => setHover(null);
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    cv.addEventListener("pointerleave", leave);
    cv.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointermove", move);
      cv.removeEventListener("pointerup", up);
      cv.removeEventListener("pointercancel", up);
      cv.removeEventListener("pointerleave", leave);
      cv.removeEventListener("wheel", wheel);
    };
  }, [open, probe, choose, clear, fitScale]);

  const zoomBy = (f: number) => {
    const v = view.current;
    if (!v) return;
    view.current = zoomAt(v, v.w / 2, v.h / 2, f, fitScale(v.w, v.h) * 0.8, MAX_S);
    dirty.current = true;
  };
  const centreOn = (x: number, z: number) => {
    const v = view.current;
    if (!v) return;
    view.current = { ...v, cx: x, cz: z };
    dirty.current = true;
  };
  const whole = () => {
    const v = view.current;
    if (!v) return;
    view.current = { ...v, cx: 0, cz: 0, s: fitScale(v.w, v.h) };
    dirty.current = true;
  };

  const go = () => {
    if (!dest) return;
    if (useWorldStore.getState().walk.inside) leaveBuilding();
    teleportTo(dest.x, dest.z, dest.yaw);
    clear();
    setOpen(false);
  };

  if (!open) return null;
  const me = courierOnMap();
  const btn = "flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-lg font-bold text-slate-800 shadow hover:bg-white";
  return (
    <div data-testid="map-overlay" className="absolute inset-0 z-30 flex flex-col gap-2 bg-slate-950/75 p-2 sm:flex-row sm:p-3" onClick={() => setOpen(false)}>
      <div ref={box} className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border-2 border-white/70 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <canvas ref={canvas} aria-label="Town map: drag to pan, scroll to zoom, click a place to set a marker" className="absolute inset-0 block h-full w-full touch-none" style={{ cursor: "grab" }} />
        <div className="pointer-events-none absolute left-3 top-3 rounded-xl bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-white">Town map · M or Esc to close</div>
        <div className="absolute right-3 top-3 flex flex-col gap-2">
          <button type="button" aria-label="Zoom in" className={btn} onClick={() => zoomBy(1.5)}>
            +
          </button>
          <button type="button" aria-label="Zoom out" className={btn} onClick={() => zoomBy(1 / 1.5)}>
            −
          </button>
          <button type="button" aria-label="Centre on me" title="Centre on me" className={btn} onClick={() => centreOn(me.x, me.z)}>
            ◎
          </button>
          <button type="button" aria-label="Whole town" title="Whole town" className={`${btn} text-sm`} onClick={whole}>
            ⤢
          </button>
        </div>
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-white/85 px-2 py-1 text-[10px] font-semibold text-slate-800">
          <div style={{ width: bar.px }} className="mb-0.5 h-1.5 border-x-2 border-b-2 border-slate-800" />
          {bar.metres} m
        </div>
        {hover && (
          <div className="pointer-events-none absolute z-10 max-w-[240px] rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-xs text-white shadow" style={{ left: hover.x, top: hover.y }}>
            <div className="truncate font-semibold">{hover.title}</div>
            {hover.sub && <div className="truncate text-white/70">{hover.sub}</div>}
          </div>
        )}
      </div>

      <aside className="flex max-h-[40%] w-full shrink-0 flex-col gap-2 overflow-y-auto rounded-2xl bg-white p-3 text-sm text-slate-900 shadow-2xl sm:max-h-none sm:w-72" onClick={(e) => e.stopPropagation()}>
        <section>
          <h2 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Destination</h2>
          {dest ? (
            <div className="mt-1">
              <div className="truncate font-semibold">📍 {dest.label}</div>
              <div className="text-xs text-slate-600">{dest.length !== undefined ? `${Math.round(dest.length)} m ${dest.byRoad ? "by road" : "straight (no street goes there)"}` : "Route shown in purple"}</div>
            </div>
          ) : (
            <div className="mt-1 text-xs text-slate-600">Click a place or a house on the map to set a marker.</div>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" disabled={!dest} onClick={go} className="rounded-full bg-amber-400 px-3 py-1 font-semibold disabled:opacity-40">
              Teleport here
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-full border border-slate-300 px-3 py-1">
              {dest ? "Walk there" : "Close"}
            </button>
            {dest && (
              <button type="button" onClick={clear} className="rounded-full border border-slate-300 px-3 py-1">
                Clear
              </button>
            )}
          </div>
        </section>

        <section>
          <h2 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Nearby</h2>
          <ul className="mt-1 flex flex-col">
            {near.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    choose(p.x, p.z, p);
                    centreOn(p.x, p.z);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-slate-100"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold text-white" style={{ background: POI_STYLE[p.kind].color }}>
                    {POI_STYLE[p.kind].glyph}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs">{p.label}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-slate-500">
                    {Math.round(p.d)} m {compass(p.x - me.x, p.z - me.z)}
                  </span>
                </button>
              </li>
            ))}
            {near.length === 0 && <li className="text-xs text-slate-500">Nothing marked near you.</li>}
          </ul>
        </section>

        <section>
          <h2 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Legend</h2>
          <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1">
            {POI_KINDS.filter((k) => mapInfo.pois.some((p) => p.kind === k)).map((k) => (
              <label key={k} className="flex cursor-pointer items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={kinds.has(k)}
                  onChange={() =>
                    setKinds((s) => {
                      const n = new Set(s);
                      if (n.has(k)) n.delete(k);
                      else n.add(k);
                      return n;
                    })
                  }
                />
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-extrabold text-white" style={{ background: POI_STYLE[k].color }}>
                  {POI_STYLE[k].glyph}
                </span>
                <span className="truncate">{POI_STYLE[k].name}</span>
              </label>
            ))}
            <span className="flex items-center gap-1.5 text-xs">
              <span className="h-1.5 w-4 rounded bg-purple-500" /> Route
            </span>
          </div>
        </section>
      </aside>
    </div>
  );
}
