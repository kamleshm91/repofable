import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { mulberry32 } from "@/lib/layout/random";
import { panBy, scaleBar, toScreen, toWorld, zoomAt, type MapView } from "@/ui/map/drawMap";
import { compass, nearestPois, planMapPois } from "@/world/mapPois";
import { keepRoute, offRoute, planRoute, route } from "@/world/mapRoute";
import { buildRoadGraph, shortestRoute } from "@/world/roadGraph";
import { townStreets } from "@/world/streetNetwork";
import { fitBuildingsToStreets } from "@/world/walk/buildingFit";
import { largeRepo, mediumRepo, tinyRepo } from "../fixtures/repos";

type Road = { id: string; kind: "street"; width: number; points: Array<{ x: number; z: number }> };
const street = (id: string, pts: Array<[number, number]>, width = 6): Road => ({ id, kind: "street", width, points: pts.map(([x, z]) => ({ x, z })) });

describe("town map view (D-101)", () => {
  const v: MapView = { cx: 40, cz: -20, s: 2.5, rot: 0.7, w: 800, h: 500 };

  it("screen and world are inverse at any turn", () => {
    for (const [x, z] of [
      [0, 0],
      [123, -45],
      [-300, 210],
    ]) {
      const [px, py] = toScreen(v, x, z);
      const [wx, wz] = toWorld(v, px, py);
      expect(wx).toBeCloseTo(x, 6);
      expect(wz).toBeCloseTo(z, 6);
    }
  });

  it("a radar turned to the courier's yaw puts what is ahead at the top", () => {
    const yaw = 1.1;
    const radar: MapView = { cx: 0, cz: 0, s: 1, rot: yaw, w: 100, h: 100 };
    // walk forward is (-sin yaw, -cos yaw)
    const [x, y] = toScreen(radar, -Math.sin(yaw) * 30, -Math.cos(yaw) * 30);
    expect(x).toBeCloseTo(50, 6);
    expect(y).toBeCloseTo(20, 6);
  });

  it("zooming keeps the spot under the cursor where it was, within the limits", () => {
    const z = zoomAt(v, 650, 120, 3, 0.5, 10);
    expect(z.s).toBeCloseTo(7.5, 6);
    const before = toWorld(v, 650, 120);
    const after = toWorld(z, 650, 120);
    expect(after[0]).toBeCloseTo(before[0], 6);
    expect(after[1]).toBeCloseTo(before[1], 6);
    expect(zoomAt(v, 0, 0, 100, 0.5, 10).s).toBe(10);
    expect(zoomAt(v, 0, 0, 0.001, 0.5, 10).s).toBe(0.5);
  });

  it("dragging moves the town with the pointer", () => {
    const p = toScreen(v, 10, 10);
    const moved = panBy(v, 30, -12);
    const q = toScreen(moved, 10, 10);
    expect(q[0] - p[0]).toBeCloseTo(30, 6);
    expect(q[1] - p[1]).toBeCloseTo(-12, 6);
  });

  it("the scale bar is a round number of metres", () => {
    for (const s of [0.3, 1, 2.2, 7, 14]) {
      const b = scaleBar(s);
      expect(String(b.metres)).toMatch(/^[125]0*$/);
      expect(b.px).toBeGreaterThan(35);
      expect(b.px).toBeLessThanOrEqual(90.0001);
    }
  });
});

describe("map places", () => {
  const pois = planMapPois({
    market: { x: 0, z: 0, stalls: [{ trade: "bakery", label: "src", x: 5, z: 0 } as never] },
    hall: { x: 0, z: 30, name: "README.md" },
    vendors: [
      { id: "a", kind: "kiosk", trade: "books", label: "docs", x: 50, z: 0 },
      { id: "b", kind: "icecream", trade: "fruit", label: "my_utils", x: -80, z: 0 },
      { id: "c", kind: "juggler", trade: "fruit", label: "tests", x: 0, z: -120 },
    ],
    monuments: [{ id: "m", kind: "clock", label: "lib", x: 10, z: 60 }],
    pads: [
      { id: "p1", kind: "carpark", x: 30, z: 30, bays: 6 },
      { id: "p2", kind: "layby", x: 90, z: 30, bays: 2 },
    ],
    pier: { x: 0, z0: 200 },
    windmill: null,
  });

  it("names every place for what it is and whose it is", () => {
    const by = new Map(pois.map((p) => [p.id, p]));
    expect(by.get("market")?.label).toBe("Market square");
    expect(by.get("stall:0")?.label).toBe("Bakery stall · Src");
    expect(by.get("vendor:a")?.label).toBe("Bookshop kiosk · Docs");
    expect(by.get("vendor:b")?.label).toBe("Ice-cream cart · My Utils");
    expect(by.get("vendor:c")?.kind).toBe("show");
    expect(by.get("monument:m")?.label).toBe("Clock tower · Lib");
    expect(by.get("hall")?.label).toBe("Town hall · README.md");
    expect(by.get("harbour")).toBeDefined();
    // car parks are places; lay-bys are kerbside bays, not
    expect(by.get("pad:p1")?.label).toBe("Car park · 6 spaces");
    expect(by.has("pad:p2")).toBe(false);
  });

  it("lists the nearest first, within reach and of the chosen kinds", () => {
    const near = nearestPois(pois, 45, 0, 3);
    expect(near[0].id).toBe("vendor:a");
    expect(near.map((p) => p.d)).toEqual([...near.map((p) => p.d)].sort((a, b) => a - b));
    expect(nearestPois(pois, 45, 0, 10, 20).map((p) => p.id)).toEqual(["vendor:a"]);
    expect(nearestPois(pois, 45, 0, 10, Infinity, new Set(["treat"])).map((p) => p.id)).toEqual(["vendor:b"]);
  });

  it("gives compass words with north up the map", () => {
    expect(compass(0, -10)).toBe("N");
    expect(compass(10, 0)).toBe("E");
    expect(compass(0, 10)).toBe("S");
    expect(compass(-10, -10)).toBe("NW");
  });
});

describe("road graph joins", () => {
  it("splits a long street at every side street in the order they meet it", () => {
    // three side streets landing on one straight stretch, listed out of order
    const g = buildRoadGraph([street("main", [[0, 0], [300, 0]]), street("c", [[250, 3], [250, 60]]), street("a", [[50, 3], [50, 60]]), street("b", [[150, 3], [150, 60]])]);
    const r = shortestRoute(g, { x: 50, z: 60 }, { x: 150, z: 60 })!;
    expect(r.length).toBeCloseTo(60 - 3 + 3 + 100 + 3 + 60 - 3, 0);
  });

  it("joins streets that cross part-way, with neither ending there", () => {
    const g = buildRoadGraph([street("h", [[-100, 0], [100, 0]]), street("v", [[0, -100], [0, 100]])]);
    const r = shortestRoute(g, { x: -100, z: 0 }, { x: 0, z: -100 })!;
    expect(r.length).toBeCloseTo(200, 0);
  });

  it("joins a street laid over another along a shared edge at each corner", () => {
    const g = buildRoadGraph([street("long", [[0, 0], [0, 200]]), street("twin", [[0, 50], [0, 120]]), street("side", [[3, 120], [80, 120]])]);
    const r = shortestRoute(g, { x: 0, z: 10 }, { x: 80, z: 120 })!;
    expect(r.length).toBeLessThan(110 + 80 + 1);
  });

  it("joins a dead end that stops on another street's paving, past a twin that ends at the same spot", () => {
    const g = buildRoadGraph([street("end", [[0, -100], [0, 0]], 6.5), street("twin", [[0, -60], [0, 0]], 6.5), street("beside", [[5, -20], [5, 200]], 6.5)]);
    const r = shortestRoute(g, { x: 0, z: -100 }, { x: 5, z: 150 })!;
    expect(r.length).toBeLessThan(100 + 150 + 10);
  });

  it("takes the shortest way across every fixture town without long detours", { timeout: 20_000 }, () => {
    for (const repo of [tinyRepo(), mediumRepo(), largeRepo()]) {
      const layout = layoutRepo(repo);
      fitBuildingsToStreets(layout);
      const g = buildRoadGraph(townStreets(layout));
      const rng = mulberry32(11);
      const ratios: number[] = [];
      for (let k = 0; k < 200; k++) {
        const a = g.nodes[Math.floor(rng() * g.nodes.length)];
        const b = g.nodes[Math.floor(rng() * g.nodes.length)];
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d < 20) continue;
        const r = shortestRoute(g, a, b);
        expect(r, "every street reaches every other").not.toBeNull();
        ratios.push(r!.length / d);
      }
      ratios.sort((x, y) => x - y);
      expect(ratios[Math.floor(ratios.length * 0.95)]).toBeLessThan(2.5);
      expect(ratios.reduce((s, x) => s + x, 0) / ratios.length).toBeLessThan(1.5);
    }
  });
});

describe("route to the marker", () => {
  const g = buildRoadGraph([street("h", [[-100, 0], [100, 0]]), street("v", [[0, -100], [0, 100]])]);

  it("runs from the courier onto the streets and off them to the marker", () => {
    const r = planRoute(g, { x: -80, z: 8 }, { x: 6, z: -90 });
    expect(r.byRoad).toBe(true);
    expect(r.points[0]).toEqual({ x: -80, z: 8 });
    expect(r.points[r.points.length - 1]).toEqual({ x: 6, z: -90 });
    expect(offRoute(r.points, { x: 0, z: 0 })).toBeLessThan(0.01);
    expect(r.length).toBeCloseTo(8 + 80 + 90 + 6, 0);
  });

  it("falls back to a straight line where no street goes", () => {
    const r = planRoute(null, { x: 0, z: 0 }, { x: 30, z: 40 });
    expect(r.byRoad).toBe(false);
    expect(r.length).toBeCloseTo(50, 6);
  });

  it("re-plans as the courier moves and says when they have arrived", () => {
    expect(keepRoute(g, { x: -80, z: 0 }, { x: 0, z: -90 })).toBe("route");
    const first = route.length;
    expect(keepRoute(g, { x: -40, z: 0 }, { x: 0, z: -90 })).toBe("route");
    expect(route.length).toBeLessThan(first - 30);
    expect(route.points[0]).toEqual({ x: -40, z: 0 });
    expect(keepRoute(g, { x: 0, z: -86 }, { x: 0, z: -90 })).toBe("arrived");
    expect(route.points).toEqual([]);
    expect(keepRoute(g, { x: 0, z: 0 }, null)).toBe("none");
  });
});
