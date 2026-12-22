import { expect, test } from "@playwright/test";

/*
 * Vehicles (V1): within 20 seconds of the scene being ready (the HUD chip is up), at least 2 moving vehicles exist within 80 world
 * units of the spawn and at least 1 of them is inside the camera's view; a screenshot is saved to docs/review for a human to look at.
 * Page load and shader compile on the software rasterizer are slow, so the 20 s clock starts when the HUD chip appears.
 */
interface Dbg {
  __vehicles?: { positions: () => Array<{ x: number; z: number; kind: string }>; debug: { inView: number; active: number } };
  __walk?: { state: { x: number; z: number; yaw: number } };
}

test("ambient vehicles appear near the spawn within 20 seconds", async ({ page }) => {
  await page.setViewportSize({ width: 1470, height: 800 });
  // A shader that fails to compile draws nothing and only logs: fail on any WebGL program error.
  const shaderErrors: string[] = [];
  page.on("console", (m) => m.type() === "error" && /Shader Error|WebGLProgram/.test(m.text()) && shaderErrors.push(m.text().slice(0, 400)));
  await page.goto("/?walk=1&debug=1&quality=medium&repo=https://github.com/pallets/flask");
  await page.waitForSelector('[data-hud="chip"]', { timeout: 180_000 });
  const t0 = Date.now();
  await page.waitForFunction(
    () => {
      const w = window as unknown as Dbg;
      if (!w.__vehicles || !w.__walk) return false;
      const s = w.__walk.state;
      return w.__vehicles.positions().filter((p) => Math.hypot(p.x - s.x, p.z - s.z) < 80).length >= 2;
    },
    undefined,
    { timeout: 20_000 },
  );
  const seconds = (Date.now() - t0) / 1000;
  const info = await page.evaluate(() => {
    const w = window as unknown as Dbg;
    const s = w.__walk!.state;
    const near = w.__vehicles!.positions().filter((p) => Math.hypot(p.x - s.x, p.z - s.z) < 80);
    return { near: near.map((p) => p.kind), inView: w.__vehicles!.debug.inView, active: w.__vehicles!.debug.active };
  });
  console.log(`vehicles within 80 units of the spawn after ${seconds.toFixed(1)} s: ${info.near.join(", ")}; active ${info.active}`);
  expect(info.near.length).toBeGreaterThanOrEqual(2);
  // Look round the spawn (a camera turn in eight steps) until a moving vehicle is in view, then save the picture.
  let seen = false;
  for (let k = 0; k < 8 && !seen; k++) {
    await page.evaluate((yaw) => ((window as unknown as Dbg).__walk!.state as { yaw: number }).yaw = yaw, (k * Math.PI) / 4);
    await page.waitForTimeout(900);
    seen = (await page.evaluate(() => (window as unknown as Dbg).__vehicles!.debug.inView)) >= 1;
  }
  expect(seen, "a moving vehicle is inside the camera view").toBe(true);
  expect(shaderErrors, "no shader compile errors").toEqual([]);
  await page.screenshot({ path: "docs/review/vehicles-spawn.png" });
});
