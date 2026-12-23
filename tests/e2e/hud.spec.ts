import { expect, test, type Page } from "@playwright/test";

/*
 * HUD layout test (D-059): at three screen sizes the default HUD has no overlapping elements, keeps 24 px from the screen edges,
 * leaves the central 50 percent clear (the interaction prompt is the one allowed exception: it belongs to the target) and covers under 12 percent of the screen.
 */
const URL = "/?walk=1&quality=low&repo=https://github.com/pallets/flask&p=10,30&r=0";
const SIZES = [
  { name: "1280x720", viewport: { width: 1280, height: 720 }, touch: false },
  { name: "1920x1080", viewport: { width: 1920, height: 1080 }, touch: false },
  { name: "phone 390x844", viewport: { width: 390, height: 844 }, touch: true },
];

interface R {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  exempt: boolean;
}
const rects = (page: Page): Promise<R[]> =>
  page.$$eval("[data-hud]", (els) =>
    els
      .map((e) => {
        const r = e.getBoundingClientRect();
        return { id: e.getAttribute("data-hud") ?? "?", x: r.x, y: r.y, w: r.width, h: r.height, exempt: e.getAttribute("data-hud-exempt") === "center" };
      })
      .filter((r) => r.w > 0 && r.h > 0),
  );

export function layoutProblems(rs: R[], vw: number, vh: number): string[] {
  const out: string[] = [];
  const center = { x: vw * 0.25, y: vh * 0.25, w: vw * 0.5, h: vh * 0.5 };
  const hit = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  rs.forEach((r, i) => {
    if (r.x < 23.5 || r.y < 23.5 || r.x + r.w > vw - 23.5 || r.y + r.h > vh - 23.5) out.push(`${r.id} is closer than 24 px to the screen edge`);
    if (!r.exempt && hit(r, center)) out.push(`${r.id} is inside the central 50 percent`);
    for (const o of rs.slice(i + 1)) if (hit(r, o)) out.push(`${r.id} overlaps ${o.id}`);
  });
  const area = rs.reduce((s, r) => s + r.w * r.h, 0);
  if (area > 0.12 * vw * vh) out.push(`HUD covers ${((100 * area) / (vw * vh)).toFixed(1)} percent of the screen (limit 12)`);
  return out;
}

for (const s of SIZES) {
  test.describe(s.name, () => {
    test.use({ viewport: s.viewport, hasTouch: s.touch, isMobile: s.touch });

    test("default HUD is tidy, then the overlays behave", async ({ page }) => {
      await page.goto(URL);
      await page.waitForSelector('[data-hud="chip"]', { timeout: 180_000 });
      // with the control hint showing (first 10 s) ...
      await page.waitForTimeout(1500);
      const early = await rects(page);
      expect(early.map((r) => r.id)).toContain("chip");
      expect(layoutProblems(early, s.viewport.width, s.viewport.height), "while the hint shows").toEqual([]);
      // ... and after it has gone
      await page.waitForTimeout(10_000);
      const late = await rects(page);
      expect(late.some((r) => r.id === "hint")).toBe(false);
      expect(layoutProblems(late, s.viewport.width, s.viewport.height), "after the hint").toEqual([]);

      if (!s.touch) {
        // Esc opens the menu and closes it again; "/" opens the palette and Esc closes it; P hides the HUD
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("pause-menu")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("pause-menu")).toBeHidden();
        await page.keyboard.press("/");
        await expect(page.getByTestId("palette")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("palette")).toBeHidden();
        await expect(page.getByTestId("pause-menu")).toBeHidden(); // the same Esc must not also open the menu
        await page.keyboard.press("KeyP");
        await expect(page.getByTestId("photo-bar")).toBeVisible();
        expect(await rects(page)).toEqual([]);
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("photo-bar")).toBeHidden();
        await expect(page.locator('[data-hud="chip"]')).toBeVisible();

        // The town map (D-101): M opens it; a nearby place sets the marker and a route by road; Esc closes it and the route pill under
        // the minimap shows the distance, still within the HUD's layout rules; the marker clears from the map again.
        await page.keyboard.press("KeyM");
        const map = page.getByTestId("map-overlay");
        await expect(map).toBeVisible();
        await page.getByRole("button", { name: "Zoom in" }).click();
        await page.getByRole("button", { name: "Zoom out" }).click();
        await map.locator("aside li button").first().click();
        await expect(map.getByText(/\d+ m (by road|straight)/)).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(map).toBeHidden();
        await expect(page.getByTestId("pause-menu")).toBeHidden();
        await expect(page.getByTestId("route-info")).toContainText(/\d+ m ·/);
        expect(layoutProblems(await rects(page), s.viewport.width, s.viewport.height), "with a route").toEqual([]);
        await page.keyboard.press("KeyM");
        await map.getByRole("button", { name: "Clear" }).click();
        await page.keyboard.press("Escape");
        // with no marker the pill names a nearby place, or is gone
        await expect(page.getByTestId("route-info").filter({ hasText: /\d+ m ·/ })).toHaveCount(0);
      }
    });
  });
}
