import { placeName } from "./addresses";
import type { MarketPlan, Trade } from "./marketPlan";
import type { Monument } from "./monumentPlan";

/*
 * The places the town map marks (D-101): every icon comes from a plan the world itself is built from, so a map icon always has something
 * standing under it. Pure: the walk scene hands its plans in, the map draws what comes out.
 */

export type PoiKind = "market" | "hall" | "stall" | "shop" | "treat" | "flowers" | "show" | "carpark" | "monument" | "park" | "harbour" | "windmill";

export interface MapPoi {
  id: string;
  kind: PoiKind;
  x: number;
  z: number;
  /** What it is, then whose it is: "Bakery kiosk · Utils". */
  label: string;
}

/** How each kind looks on the map, in legend order. `zoom` is the map scale (pixels per metre) from which it shows. */
export const POI_STYLE: Record<PoiKind, { name: string; color: string; glyph: string; zoom: number; square?: boolean }> = {
  market: { name: "Market", color: "#f08a24", glyph: "M", zoom: 0 },
  hall: { name: "Town hall", color: "#e0402c", glyph: "H", zoom: 0 },
  harbour: { name: "Harbour", color: "#1f6fb2", glyph: "⚓", zoom: 0 },
  windmill: { name: "Windmill", color: "#8a5a2b", glyph: "W", zoom: 0 },
  carpark: { name: "Car park", color: "#2563eb", glyph: "P", zoom: 0, square: true },
  park: { name: "Green", color: "#2f8a3a", glyph: "♣", zoom: 0.5 },
  monument: { name: "Monument", color: "#64748b", glyph: "◆", zoom: 0.6 },
  // Street trade shows once the map is zoomed in on a neighbourhood: at the whole-town view it buried the landmarks (D-102).
  shop: { name: "Kiosk", color: "#16a34a", glyph: "$", zoom: 1.8 },
  treat: { name: "Ice-cream cart", color: "#ec4899", glyph: "I", zoom: 1.8 },
  flowers: { name: "Flower barrow", color: "#c026d3", glyph: "F", zoom: 1.8 },
  show: { name: "Street show", color: "#7c3aed", glyph: "♪", zoom: 1.8 },
  stall: { name: "Market stall", color: "#ea580c", glyph: "S", zoom: 3 },
};

export const POI_KINDS = Object.keys(POI_STYLE) as PoiKind[];

const TRADE_SHOP: Record<Trade, string> = {
  fruit: "Greengrocer",
  bakery: "Bakery",
  books: "Bookshop",
  remedies: "Apothecary",
  flowers: "Florist",
  pottery: "Pottery",
  cloth: "Draper",
};

const VENDOR: Record<string, { kind: PoiKind; name: (trade: Trade) => string }> = {
  kiosk: { kind: "shop", name: (t) => `${TRADE_SHOP[t]} kiosk` },
  icecream: { kind: "treat", name: () => "Ice-cream cart" },
  flowercart: { kind: "flowers", name: () => "Flower barrow" },
  puppets: { kind: "show", name: () => "Puppet theatre" },
  music: { kind: "show", name: () => "Street musicians" },
  juggler: { kind: "show", name: () => "Juggler" },
};

const MONUMENT: Record<Monument["kind"], string> = { statue: "Statue", obelisk: "Obelisk", clock: "Clock tower", fountain: "Fountain" };

export interface PoiInput {
  market: Pick<MarketPlan, "x" | "z" | "stalls"> | null;
  /** The neighbourhood squares (D-111), with their names. */
  squares?: ReadonlyArray<Pick<MarketPlan, "x" | "z" | "stalls" | "name">>;
  /** The town hall's front door, and the repo's name. */
  hall: { x: number; z: number; name: string } | null;
  vendors: ReadonlyArray<{ id: string; kind: string; trade: Trade; label: string; x: number; z: number }>;
  monuments: ReadonlyArray<Pick<Monument, "id" | "kind" | "label" | "x" | "z">>;
  pads: ReadonlyArray<{ id: string; kind: string; x: number; z: number; bays: number }>;
  pier: { x: number; z0: number } | null;
  windmill: { x: number; z: number } | null;
  /** The courts' greens (D-102), with their folder's name. */
  greens?: ReadonlyArray<{ id: string; x: number; z: number; folder: string }>;
}

export function planMapPois(input: PoiInput): MapPoi[] {
  const out: MapPoi[] = [];
  const own = (label: string) => placeName(label) || label;
  if (input.market) {
    out.push({ id: "market", kind: "market", x: input.market.x, z: input.market.z, label: "Market square" });
    input.market.stalls.forEach((s, i) => out.push({ id: `stall:${i}`, kind: "stall", x: s.x, z: s.z, label: `${TRADE_SHOP[s.trade]} stall · ${own(s.label)}` }));
  }
  (input.squares ?? []).forEach((q, n) => {
    out.push({ id: `market:${n + 1}`, kind: "market", x: q.x, z: q.z, label: q.name });
    q.stalls.forEach((s, i) => out.push({ id: `stall:${n + 1}:${i}`, kind: "stall", x: s.x, z: s.z, label: `${TRADE_SHOP[s.trade]} stall · ${own(s.label)}` }));
  });
  if (input.hall) out.push({ id: "hall", kind: "hall", x: input.hall.x, z: input.hall.z, label: `Town hall · ${input.hall.name}` });
  for (const v of input.vendors) {
    const t = VENDOR[v.kind];
    if (t) out.push({ id: `vendor:${v.id}`, kind: t.kind, x: v.x, z: v.z, label: `${t.name(v.trade)} · ${own(v.label)}` });
  }
  for (const m of input.monuments) out.push({ id: `monument:${m.id}`, kind: "monument", x: m.x, z: m.z, label: `${MONUMENT[m.kind]} · ${own(m.label)}` });
  for (const g of input.greens ?? []) out.push({ id: `green:${g.id}`, kind: "park", x: g.x, z: g.z, label: `${own(g.folder)} Green` });
  for (const p of input.pads) if (p.kind === "carpark") out.push({ id: `pad:${p.id}`, kind: "carpark", x: p.x, z: p.z, label: `Car park · ${p.bays} spaces` });
  if (input.pier) out.push({ id: "harbour", kind: "harbour", x: input.pier.x, z: input.pier.z0, label: "Harbour" });
  if (input.windmill) out.push({ id: "windmill", kind: "windmill", x: input.windmill.x, z: input.windmill.z, label: "Windmill" });
  return out;
}

/** The `n` places nearest (x, z) within `reach`, nearest first, each with its distance; `kinds` limits which count. */
export function nearestPois(pois: readonly MapPoi[], x: number, z: number, n: number, reach = Infinity, kinds?: ReadonlySet<PoiKind>): Array<MapPoi & { d: number }> {
  return pois
    .filter((p) => !kinds || kinds.has(p.kind))
    .map((p) => ({ ...p, d: Math.hypot(p.x - x, p.z - z) }))
    .filter((p) => p.d <= reach)
    .sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : 1))
    .slice(0, n);
}

/** Compass word for the way from one point to another, north being -z on the map. */
export function compass(dx: number, dz: number): string {
  const names = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const a = Math.atan2(dx, -dz);
  return names[(Math.round(a / (Math.PI / 4)) + 8) % 8];
}
