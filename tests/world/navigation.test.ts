import { beforeEach, describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { mulberry32 } from "@/lib/layout/random";
import { useWorldStore } from "@/store/world";
import { planCamera } from "@/world/camera";
import { constrain, easeInOutCubic, frameBuilding, frameDistrict, frameTown, orbitFromCamera, orbitToPosition, sampleOrbit } from "@/world/framing";
import {
  TOWN,
  breadcrumb,
  buildNav,
  deepestDistrictAt,
  districtChain,
  isDistrictInFocus,
  isInFocus,
  isValidTarget,
  nextDistrictToward,
  parentOf,
  type FocusTarget,
  type TownNav,
} from "@/world/navigation";
import { searchTown } from "@/world/search";
import { buildTownIndex } from "@/world/townIndex";
import { largeRepo, mediumRepo, smallRepo } from "../fixtures/repos";

function setup(make = mediumRepo) {
  const repo = make();
  const layout = layoutRepo(repo);
  const nav = buildNav(layout, "acme/town")!;
  return { repo, layout, nav, entries: buildTownIndex(repo, layout), plan: planCamera(layout.bounds) };
}

describe("navigation structure", () => {
  it("every building and district can climb to the town, one level at a time", () => {
    const { nav } = setup(largeRepo);
    const targets: FocusTarget[] = [...nav.districts.keys()].map((id) => ({ kind: "district", id }));
    for (const id of nav.lots.keys()) targets.push({ kind: "building", id });
    for (const start of targets) {
      let t = start;
      let steps = 0;
      while (t.kind !== "town") {
        const up = parentOf(nav, t);
        expect(isValidTarget(nav, up)).toBe(true);
        t = up;
        expect(++steps).toBeLessThan(20);
      }
    }
  });

  it("a building's parent is the district it stands in, and root files go straight to the town", () => {
    const { nav } = setup(smallRepo);
    for (const [fileId, districtId] of nav.lotDistrict) expect(parentOf(nav, { kind: "building", id: fileId })).toEqual({ kind: "district", id: districtId });
    const rootFiles = [...nav.lots.keys()].filter((id) => !nav.lotDistrict.has(id));
    for (const id of rootFiles) expect(parentOf(nav, { kind: "building", id })).toEqual(TOWN);
    expect(parentOf(nav, TOWN)).toEqual(TOWN);
  });

  it("rejects ids that are not in this town", () => {
    const { nav } = setup(smallRepo);
    expect(isValidTarget(nav, { kind: "district", id: "nope" })).toBe(false);
    expect(isValidTarget(nav, { kind: "building", id: "nope" })).toBe(false);
  });

  it("builds a breadcrumb from repo to file, each crumb jumping to its own level", () => {
    const { nav } = setup(smallRepo);
    const file = [...nav.lotDistrict.keys()].find((id) => id.includes(":src/"))!;
    const crumbs = breadcrumb(nav, { kind: "building", id: file });
    expect(crumbs[0]).toEqual({ label: "acme/town", target: TOWN });
    expect(crumbs.at(-1)).toEqual({ label: file.slice(file.lastIndexOf("/") + 1), target: { kind: "building", id: file } });
    expect(crumbs.map((c) => c.label)).toContain("src");
    expect(breadcrumb(nav, TOWN)).toHaveLength(1);
    for (const c of crumbs) expect(isValidTarget(nav, c.target)).toBe(true);
  });
});

describe("clicking ground", () => {
  it("steps one level at a time toward the clicked point, never past the deepest district", () => {
    const { nav } = setup(largeRepo);
    const deep = [...nav.districts.values()].sort((a, b) => b.level - a.level)[0];
    const chain = districtChain(nav, deep.x, deep.z);
    expect(chain.at(-1)?.folderId).toBe(deep.folderId);
    let focus: FocusTarget = TOWN;
    for (let i = 0; i < chain.length; i++) {
      const next = nextDistrictToward(nav, focus, deep.x, deep.z);
      expect(next).toEqual({ kind: "district", id: chain[i].folderId });
      focus = next!;
    }
    expect(nextDistrictToward(nav, focus, deep.x, deep.z)).toBeNull();
    expect(deepestDistrictAt(nav, deep.x, deep.z)).toEqual({ kind: "district", id: deep.folderId });
  });

  it("ignores clicks outside the town", () => {
    const { nav, layout } = setup(smallRepo);
    expect(nextDistrictToward(nav, TOWN, layout.bounds.width * 5, 0)).toBeNull();
    expect(deepestDistrictAt(nav, layout.bounds.width * 5, 0)).toBeNull();
  });
});

describe("fading unrelated places", () => {
  it("keeps everything visible at town level and only the focused district otherwise", () => {
    const { nav } = setup(mediumRepo);
    const lotIds = [...nav.lotDistrict.keys()];
    for (const id of lotIds) expect(isInFocus(nav, TOWN, id)).toBe(true);
    const district = [...nav.districts.values()].find((d) => lotIds.some((id) => nav.lotDistrict.get(id) === d.folderId))!;
    const focus: FocusTarget = { kind: "district", id: district.folderId };
    const lit = lotIds.filter((id) => isInFocus(nav, focus, id));
    expect(lit.length).toBeGreaterThan(0);
    expect(lit.length).toBeLessThan(lotIds.length);
    for (const id of lit) expect(nav.lotDistrict.get(id)).toBeDefined();
    expect(isDistrictInFocus(nav, focus, district.folderId)).toBe(true);
    // Focusing a building keeps its whole district lit.
    const first = lit[0];
    const sibling = lit.filter((id) => nav.lotDistrict.get(id) === nav.lotDistrict.get(first)).at(-1)!;
    expect(isInFocus(nav, { kind: "building", id: first }, sibling)).toBe(true);
    const outsider = lotIds.find((id) => !lit.includes(id))!;
    expect(isInFocus(nav, { kind: "building", id: first }, outsider)).toBe(false);
  });
});

describe("camera framing", () => {
  it("every frame is above the ground, in range, and aimed inside the town", () => {
    for (const aspect of [0.5, 1.6, 3]) {
      const { layout, plan } = setup(largeRepo);
      const home = orbitFromCamera(plan.position, plan.target);
      for (const d of layout.districts) {
        const o = frameDistrict(d, plan, aspect, home);
        expectSane(o, plan);
      }
      for (const lot of layout.lots.slice(0, 400)) expectSane(frameBuilding(lot, plan, aspect, home), plan);
      expectSane(frameTown(plan, 2), plan);
    }
  });

  it("round-trips between orbit and position", () => {
    const o = { target: [3, 1, -4] as [number, number, number], distance: 50, azimuth: 1.2, polar: 0.8 };
    const back = orbitFromCamera(orbitToPosition(o), o.target);
    expect(back.distance).toBeCloseTo(50);
    expect(back.azimuth).toBeCloseTo(1.2);
    expect(back.polar).toBeCloseTo(0.8);
  });

  it("clamps impossible poses", () => {
    const plan = planCamera({ width: 100, depth: 100 });
    const o = constrain({ target: [9999, -5, -9999], distance: 0.01, azimuth: 0, polar: 3 }, plan);
    expectSane(o, plan);
    expect(o.target[0]).toBe(plan.panLimit.x);
    expect(o.target[1]).toBe(0);
  });

  it("tweens from start to end monotonically, and takes the short way around", () => {
    const plan = planCamera({ width: 300, depth: 300 });
    const a = frameTown(plan, 0.2);
    const b = frameTown(plan, 6.0); // almost a full turn away, which is a small turn the other way
    const start = sampleOrbit(a, b, 0);
    expect(start.distance).toBeCloseTo(a.distance, 6);
    expect(start.azimuth).toBeCloseTo(a.azimuth, 9);
    expect(start.target).toEqual(a.target);
    const end = sampleOrbit(a, b, 1);
    expect(Math.cos(end.azimuth)).toBeCloseTo(Math.cos(6.0));
    expect(Math.abs(sampleOrbit(a, b, 0.5).azimuth - a.azimuth)).toBeLessThan(1.5);
    let prev = -1;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const e = easeInOutCubic(t);
      expect(e).toBeGreaterThanOrEqual(prev);
      prev = e;
    }
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(2)).toBe(1);
  });

  it("never dips under the ground at any point of any flight", () => {
    const { layout, plan } = setup(largeRepo);
    const home = orbitFromCamera(plan.position, plan.target);
    const lots = layout.lots;
    for (let i = 0; i < 60; i++) {
      const from = frameBuilding(lots[(i * 37) % lots.length], plan, 1.6, home);
      const to = frameDistrict(layout.districts[(i * 11) % layout.districts.length], plan, 1.6, from);
      for (let t = 0; t <= 1; t += 0.1) expect(orbitToPosition(constrain(sampleOrbit(from, to, t), plan))[1]).toBeGreaterThan(0);
    }
  });
});

function expectSane(o: ReturnType<typeof frameTown>, plan: ReturnType<typeof planCamera>) {
  expect(Number.isFinite(o.distance) && o.target.every(Number.isFinite) && Number.isFinite(o.azimuth)).toBe(true);
  expect(o.distance).toBeGreaterThanOrEqual(plan.minDistance - 1e-9);
  expect(o.distance).toBeLessThanOrEqual(plan.maxDistance + 1e-9);
  expect(o.polar).toBeLessThanOrEqual(plan.maxPolarAngle + 1e-9);
  expect(orbitToPosition(o)[1]).toBeGreaterThan(0);
  expect(Math.abs(o.target[0])).toBeLessThanOrEqual(plan.panLimit.x + 1e-9);
  expect(Math.abs(o.target[2])).toBeLessThanOrEqual(plan.panLimit.z + 1e-9);
}

describe("search", () => {
  it("finds files by name, ranks exact before prefix before path matches, and is stable", () => {
    const { entries, nav } = setup(smallRepo);
    const results = searchTown(entries, nav.districts.values(), "app");
    expect(results[0].label).toBe("App.tsx");
    expect(results[0].target).toEqual({ kind: "building", id: results[0].key });
    expect(searchTown(entries, nav.districts.values(), "app")).toEqual(results);
    expect(searchTown(entries, nav.districts.values(), "  ")).toEqual([]);
    expect(searchTown(entries, nav.districts.values(), "zzzzzz")).toEqual([]);
    expect(searchTown(entries, nav.districts.values(), "APP.TSX")[0].label).toBe("App.tsx");
  });

  it("finds folders and limits the result count", () => {
    const { entries, nav } = setup(largeRepo);
    const folder = [...nav.districts.values()][0];
    const hit = searchTown(entries, nav.districts.values(), folder.label).find((r) => r.kind === "folder" && r.key === folder.folderId);
    expect(hit?.target).toEqual({ kind: "district", id: folder.folderId });
    expect(searchTown(entries, nav.districts.values(), "e", 5).length).toBeLessThanOrEqual(5);
    // Every result must be navigable.
    for (const r of searchTown(entries, nav.districts.values(), "e", 20)) expect(isValidTarget(nav, r.target)).toBe(true);
  });
});

describe("focus state machine", () => {
  let nav: TownNav;
  beforeEach(() => {
    nav = setup(largeRepo).nav;
    useWorldStore.getState().reset();
    useWorldStore.getState().setNav(nav);
  });

  it("starts at the town and keeps zoomLevel and focusId in step with focus", () => {
    const s = useWorldStore.getState();
    expect(s).toMatchObject({ zoomLevel: "town", focusId: null });
    const d = [...nav.districts.keys()][0];
    s.focusOn({ kind: "district", id: d });
    expect(useWorldStore.getState()).toMatchObject({ zoomLevel: "district", focusId: d });
    const file = [...nav.lotDistrict.keys()][0];
    useWorldStore.getState().focusOn({ kind: "building", id: file });
    expect(useWorldStore.getState()).toMatchObject({ zoomLevel: "building", focusId: file });
    useWorldStore.getState().goUp();
    expect(useWorldStore.getState().zoomLevel).toBe("district");
  });

  it("ignores unknown targets and goUp at the town", () => {
    const s = useWorldStore.getState();
    s.focusOn({ kind: "building", id: "ghost" });
    s.goUp();
    expect(useWorldStore.getState()).toMatchObject({ zoomLevel: "town", focusId: null });
  });

  it("stays valid after thousands of random clicks, ups, and jumps", () => {
    const rng = mulberry32(7);
    const districts = [...nav.districts.keys()];
    const files = [...nav.lots.keys()];
    for (let i = 0; i < 5000; i++) {
      const s = useWorldStore.getState();
      const r = rng();
      if (r < 0.35) s.focusOn({ kind: "building", id: rng() < 0.1 ? "ghost" : files[Math.floor(rng() * files.length)] });
      else if (r < 0.7) s.focusOn({ kind: "district", id: districts[Math.floor(rng() * districts.length)] });
      else if (r < 0.9) s.goUp();
      else s.focusOn(TOWN);
      const { focus, zoomLevel, focusId } = useWorldStore.getState();
      expect(isValidTarget(nav, focus)).toBe(true);
      expect(zoomLevel).toBe(focus.kind);
      expect(focusId).toBe(focus.kind === "town" ? null : focus.id);
    }
    for (let i = 0; i < 50; i++) useWorldStore.getState().goUp();
    expect(useWorldStore.getState().focus).toEqual(TOWN);
  });

  it("clears hover when the focus changes", () => {
    const s = useWorldStore.getState();
    s.setHover("x", 1, 1);
    s.focusOn({ kind: "district", id: [...nav.districts.keys()][0] });
    expect(useWorldStore.getState().hoverId).toBeNull();
  });
});
