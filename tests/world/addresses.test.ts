import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { placeName, planAddresses, planNameBoards, streetNames } from "@/world/addresses";
import { townStreets } from "@/world/streetNetwork";
import { doorLabel } from "@/world/walk/interactions";
import { largeRepo, mediumRepo, tinyRepo } from "../fixtures/repos";

// D-097: street names from folder names, house numbers along each street, name boards at the corners. Generic for any repo.
describe("addresses", () => {
  const layouts = [layoutRepo(tinyRepo()), layoutRepo(mediumRepo()), layoutRepo(largeRepo())];

  it("turns any folder name into a place name", () => {
    expect(placeName("__tests__")).toBe("Tests");
    expect(placeName(".github")).toBe("Github");
    expect(placeName("@types")).toBe("Types");
    expect(placeName("compiler-sfc")).toBe("Compiler Sfc");
    expect(placeName("reactiveUtils")).toBe("Reactive Utils");
    expect(placeName("v2_api")).toBe("V 2 Api");
    expect(placeName("UI")).toBe("UI");
    expect(placeName("a-very-long-folder-name-indeed")).toBe("A Very Long");
    expect(placeName("名前")).toBe("名前");
    expect(placeName("...")).toBe("");
  });

  it("names every street, uniquely, the ring road included", () => {
    for (const l of layouts) {
      const names = streetNames(l);
      const streets = townStreets(l).filter((r) => r.kind === "street");
      expect(names.size).toBe(streets.length);
      expect(new Set([...names.values()].map((n) => n.toLowerCase())).size).toBe(names.size);
      expect(names.get("ring-road")).toBe("Ring Road");
      for (const n of names.values()) expect(n).toMatch(/^\S.*\S$/);
    }
  });

  it("is deterministic", () => {
    const again = layoutRepo(mediumRepo());
    expect([...streetNames(again)]).toEqual([...streetNames(layouts[1])]);
    expect([...planAddresses(again).values()]).toEqual([...planAddresses(layouts[1]).values()]);
    expect(planNameBoards(again, 2.4)).toEqual(planNameBoards(layouts[1], 2.4));
  });

  it("numbers every house, odd on one side and even on the other, with no number used twice on a street", () => {
    for (const l of layouts) {
      const addr = planAddresses(l);
      expect(addr.size).toBe(l.lots.length);
      const byStreet = new Map<string, number[]>();
      for (const a of addr.values()) (byStreet.get(a.roadId) ?? byStreet.set(a.roadId, []).get(a.roadId)!).push(a.number);
      for (const nums of byStreet.values()) {
        expect(new Set(nums).size).toBe(nums.length);
        // Each side counts up from its first number without gaps.
        for (const parity of [1, 0]) {
          const side = nums.filter((n) => n % 2 === parity).sort((a, b) => a - b);
          side.forEach((n, i) => expect(n).toBe(2 * i + (parity === 1 ? 1 : 2)));
        }
      }
    }
  });

  it("puts a name board at most junctions, off every street, naming streets that meet there", () => {
    for (const l of layouts.slice(1)) {
      const boards = planNameBoards(l, 2.4);
      const names = new Set(streetNames(l).values());
      expect(boards.length).toBeGreaterThan(0);
      const streets = townStreets(l).filter((r) => r.kind === "street");
      for (const b of boards) {
        expect(b.plates.length).toBeGreaterThanOrEqual(1);
        expect(b.plates.length).toBeLessThanOrEqual(2);
        for (const p of b.plates) expect(names.has(p.name)).toBe(true);
        // Clearance from the nearest street's edge, one expect per board (an expect per street made a town with courts' lanes slow).
        let clear = Infinity;
        for (const r of streets)
          for (let i = 1; i < r.points.length; i++) {
            const a = r.points[i - 1];
            const c = r.points[i];
            const ex = c.x - a.x;
            const ez = c.z - a.z;
            const t = Math.max(0, Math.min(1, ((b.x - a.x) * ex + (b.z - a.z) * ez) / (ex * ex + ez * ez || 1)));
            clear = Math.min(clear, Math.hypot(a.x + ex * t - b.x, a.z + ez * t - b.z) - r.width / 2);
          }
        expect(clear).toBeGreaterThan(0);
      }
    }
  });

  it("the door prompt carries the address when there is one", () => {
    expect(doorLabel("app.py", "12 Mill Lane")).toBe("Enter app.py · 12 Mill Lane");
    expect(doorLabel("app.py")).toBe("Enter app.py");
  });
});
