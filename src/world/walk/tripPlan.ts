import { hash32 } from "@/lib/layout/random";
import type { LayoutModel, LotLayout } from "@/types";
import { planVillagers, residentsFor, type Animal, type Trip } from "../life";
import { doorWorld } from "./buildingKit";
import { goodsOf } from "../goods";
import { VENDOR_SIZE, isShow, planVendors, type Vendor } from "./vendorPlan";

/*
 * Trips with a purpose (D-093). Some townspeople walk from a house to another place the repo gives them a reason to go: the house of a
 * file their file imports, a neighbour in the same folder (until a deep scan has found the imports), or a stall to shop at. Pure and
 * deterministic: the same repo, links and budget give the same trips.
 */

type Point = { x: number; z: number };
/** Import links by file id, as `buildDependencyGraph` gives them (only `out` is read). */
export type ImportLinks = ReadonlyMap<string, { out: readonly string[] }>;

/** Where someone stands to leave or reach a house: its door, a step out from the wall; the lot's front edge for a house without one. */
export function doorStep(lot: LotLayout): Point {
  const d = doorWorld(lot);
  const fx = Math.sin(lot.rotationY);
  const fz = Math.cos(lot.rotationY);
  if (d) return { x: d.x + fx * 1.2, z: d.z + fz * 1.2 };
  return { x: lot.x + fx * (lot.length / 2 + 1), z: lot.z + fz * (lot.length / 2 + 1) };
}

/** Where a customer stands at a stall: in front of its counter, at one of two places along it (`slot`), so two customers stand side by side. */
export function customerSpot(v: Vendor, slot = 0): Point {
  const size = VENDOR_SIZE[v.kind];
  const lx = (slot % 2 === 0 ? -1 : 1) * (size.w / 4);
  const lz = size.d / 2 + 1.1;
  const c = Math.cos(v.rotationY);
  const s = Math.sin(v.rotationY);
  return { x: v.x + lx * c + lz * s, z: v.z - lx * s + lz * c };
}

/** Pairs spread over the whole list rather than the first few: the k-th of n picks is the k-th of n evenly spaced items. */
function spreadPick<T>(list: readonly T[], n: number): T[] {
  if (list.length <= n) return [...list];
  return Array.from({ length: n }, (_, k) => list[Math.floor(((k + 0.5) * list.length) / n)]);
}

/** Order by a hash of the key, so neighbouring files in a folder do not all set off together. */
const shuffled = <T,>(list: readonly T[], key: (t: T) => string) => [...list].sort((a, b) => hash32(key(a)) - hash32(key(b)) || (key(a) < key(b) ? -1 : 1));

/** A shopping trip from a house to a stall (D-121): the customer buys what the stall sells, facing its counter. */
function shopTrip(home: LotLayout, v: Vendor, slot: number): Trip {
  return { id: `trip:${home.fileId}>${v.id}`, purpose: "shopping", from: doorStep(home), to: customerSpot(v, slot), goods: goodsOf(v.kind as "kiosk" | "icecream" | "flowercart", v.trade, v.color), face: v.rotationY + Math.PI };
}

/**
 * Every street stall's regular customer (D-121): someone from the nearest house not already a regular, so each kiosk, ice-cream cart and
 * flower barrow has its own comings and goings. Shows have an audience, not customers.
 */
export function planRegulars(layout: Pick<LayoutModel, "lots">, vendors: readonly Vendor[]): Trip[] {
  const lots = [...layout.lots].sort((a, b) => (a.fileId < b.fileId ? -1 : a.fileId > b.fileId ? 1 : 0));
  const used = new Set<string>();
  const out: Trip[] = [];
  for (const v of shuffled(vendors.filter((x) => !isShow(x.kind)), (x) => `regular:${x.id}`)) {
    let best: LotLayout | null = null;
    let bd = Infinity;
    for (const l of lots) {
      if (used.has(l.fileId)) continue;
      const d = Math.hypot(l.x - v.x, l.z - v.z);
      if (d < bd) {
        bd = d;
        best = l;
      }
    }
    if (!best) break;
    used.add(best.fileId);
    out.push(shopTrip(best, v, 0));
  }
  return out;
}

/**
 * Up to `count` trips: two in three between houses (along real import links when there are any, otherwise between neighbours in a folder),
 * the rest shopping trips from a house to one of the three stalls nearest it (shows have an audience, not customers), standing beside the
 * stall's regular (`planRegulars`) at its counter.
 */
export function planTrips(layout: Pick<LayoutModel, "lots">, links: ImportLinks | null, vendors: readonly Vendor[], count: number): Trip[] {
  if (count <= 0 || layout.lots.length < 2) return [];
  const lots = [...layout.lots].sort((a, b) => (a.fileId < b.fileId ? -1 : a.fileId > b.fileId ? 1 : 0));
  const byId = new Map(lots.map((l) => [l.fileId, l] as const));
  const stalls = vendors.filter((v) => !isShow(v.kind));
  const shops = stalls.length ? Math.round(count / 3) : 0;
  const visits = count - shops;

  const pairs: Array<{ a: LotLayout; b: LotLayout; purpose: Trip["purpose"] }> = [];
  if (links) {
    for (const lot of lots)
      for (const to of links.get(lot.fileId)?.out ?? []) {
        const other = byId.get(to);
        if (other && other !== lot) pairs.push({ a: lot, b: other, purpose: "import" });
      }
  }
  if (pairs.length < visits) {
    // Neighbours: each house and the next one in its folder (by id), so a quiet folder still has people calling on each other.
    const byFolder = new Map<string, LotLayout[]>();
    for (const l of lots) (byFolder.get(l.folderId) ?? byFolder.set(l.folderId, []).get(l.folderId)!).push(l);
    const extra: typeof pairs = [];
    for (const group of byFolder.values()) for (let i = 1; i < group.length; i++) extra.push({ a: group[i - 1], b: group[i], purpose: "neighbour" });
    pairs.push(...spreadPick(shuffled(extra, (p) => `${p.a.fileId}>${p.b.fileId}`), visits - pairs.length));
  }
  const trips: Trip[] = spreadPick(shuffled(pairs, (p) => `${p.a.fileId}>${p.b.fileId}`), visits).map((p) => ({
    id: `trip:${p.a.fileId}>${p.b.fileId}`,
    purpose: p.purpose,
    from: doorStep(p.a),
    to: doorStep(p.b),
  }));

  const shopping: Trip[] = [];
  if (shops > 0) {
    for (const home of spreadPick(shuffled(lots, (l) => `shop:${l.fileId}`), shops)) {
      const near = stalls
        .map((v) => ({ v, d: Math.hypot(v.x - home.x, v.z - home.z) }))
        .sort((p, q) => p.d - q.d || (p.v.id < q.v.id ? -1 : 1))
        .slice(0, 3);
      // The second place at the counter: the first is the regular's.
      shopping.push(shopTrip(home, near[hash32(`stall:${home.fileId}`) % near.length].v, 1));
    }
  }
  // Shoppers among the callers, one in every three, so a town that has room for only some of the trips still has both kinds.
  const out: Trip[] = [];
  let si = 0;
  for (let i = 0; i < trips.length; i++) {
    if (i % 2 === 1 && si < shopping.length) out.push(shopping[si++]);
    out.push(trips[i]);
  }
  return out.concat(shopping.slice(si));
}

const folkCache = new WeakMap<LayoutModel, Map<string, Animal[]>>();
const linkIds = new WeakMap<object, number>();
let nextLinkId = 1;

/**
 * The town's townspeople (D-096), trips included: `residentsFor` of them, each setting off from the street in front of their own house
 * (houses spread over the whole town, in a seeded order). One shared list per (layout, links, decor budget), so the herd that draws them
 * and the traffic that gives way to them see the very same walkers. How many are drawn at once is the herd's business (the quality tier).
 */
export function townsfolk(layout: LayoutModel, links: ImportLinks | null, decor: number): Animal[] {
  const per = folkCache.get(layout) ?? folkCache.set(layout, new Map()).get(layout)!;
  let lid = 0;
  if (links) {
    lid = linkIds.get(links) ?? nextLinkId++;
    linkIds.set(links, lid);
  }
  const key = `${lid}|${decor}`;
  const hit = per.get(key);
  if (hit) return hit;
  const count = residentsFor(layout.lots);
  // Three candidates for each errand-runner, as some houses stand too far from a street to set off from.
  const vendors = planVendors(layout, decor);
  const trips = planTrips(layout, links, vendors, count);
  const homes = spreadPick(shuffled(layout.lots, (l) => `home:${l.fileId}`), count).map(doorStep);
  // Plus a regular customer for every stall (D-121): drawn only near the courier like everyone else, so a big town costs no more per frame.
  const out = planVillagers(layout, count, trips, homes, planRegulars(layout, vendors));
  per.set(key, out);
  return out;
}
