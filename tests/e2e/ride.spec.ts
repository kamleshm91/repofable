import { expect, test } from "@playwright/test";

/*
 * Rideable tricycle (V2): F mounts next to it, W pedals up to the cruise speed, D steers on an arc (the heading changes),
 * the camera pulls back, and F gets off again. Software rendering, so only behaviour is checked, never frame rate.
 */
interface Dbg {
  __walk?: { state: { x: number; z: number; yaw: number; speed: number }; ride: { on: boolean; parked: { x: number; z: number }; state: { x: number; z: number; heading: number; v: number }; parcels: string[]; lastDismount: string | null } };
}

test("mount, ride at speed, steer, dismount", async ({ page }) => {
  await page.setViewportSize({ width: 1470, height: 800 });
  await page.goto("/?walk=1&debug=1&quality=low&repo=https://github.com/pallets/flask");
  await page.waitForSelector('[data-hud="chip"]', { timeout: 180_000 });
  await page.waitForTimeout(3000);
  // Stand beside the parked trike, and check the prompt offers it.
  await page.evaluate(() => {
    const w = (window as unknown as Dbg).__walk!;
    w.state.x = w.ride.parked.x + 1.5;
    w.state.z = w.ride.parked.z;
  });
  await expect(page.getByText("Ride the delivery trike")).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press("KeyF");
  await page.waitForFunction(() => (window as unknown as Dbg).__walk!.ride.on === true, undefined, { timeout: 5000 });
  const h0 = await page.evaluate(() => (window as unknown as Dbg).__walk!.ride.state.heading);
  // Pedal: speed rises toward 6 m/s = 14.4 units/s.
  await page.keyboard.down("KeyW");
  // The software rasterizer runs a few frames per second and the step is capped at 50 ms, so wait on the state, not the clock.
  await page.waitForFunction(() => (window as unknown as Dbg).__walk!.ride.state.v > 10 || !(window as unknown as Dbg).__walk!.ride.on, undefined, { timeout: 60_000 });
  const mid = await page.evaluate(() => (window as unknown as Dbg).__walk!.ride.state.v);
  expect(mid, "speed while pedalling (units/s; 6 m/s is 14.4)").toBeGreaterThan(10);
  // Steer right for a second: the heading changes (an arc), the courier keeps moving.
  await page.keyboard.down("KeyD");
  await page.waitForTimeout(2500);
  await page.screenshot({ path: "docs/review/ride.png" });
  await page.keyboard.up("KeyD");
  const turned = await page.evaluate(() => (window as unknown as Dbg).__walk!.ride.state.heading);
  expect(Math.abs(turned - h0), "heading changed by steering").toBeGreaterThan(0.1);
  // D is a right turn: the heading (which grows toward the rider's left) must shrink.
  expect(turned, "D turns right").toBeLessThan(h0);
  await page.keyboard.up("KeyW");
  // Ride ends by an auto-dismount (door, wall bump) or by F.
  const on = await page.evaluate(() => (window as unknown as Dbg).__walk!.ride.on);
  if (on) {
    await page.keyboard.press("KeyF");
    await page.waitForFunction(() => (window as unknown as Dbg).__walk!.ride.on === false, undefined, { timeout: 5000 });
  }
  const after = await page.evaluate(() => (window as unknown as Dbg).__walk!.ride);
  expect(after.on).toBe(false);
  expect(after.lastDismount).not.toBeNull();
});

/* Any vehicle on the street can be ridden, not only the delivery trike (D-070): stand by a moving one, press F, and the ride is on as that kind. */
test("mount an ambient vehicle and drive it", async ({ page }) => {
  await page.setViewportSize({ width: 1470, height: 800 });
  await page.goto("/?walk=1&debug=1&quality=medium&repo=https://github.com/pallets/flask");
  await page.waitForSelector('[data-hud="chip"]', { timeout: 180_000 });
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __vehicles?: { positions: () => unknown[] } };
      return !!w.__vehicles && w.__vehicles.positions().length > 0;
    },
    undefined,
    { timeout: 60_000 },
  );
  // Keep the courier beside the nearest moving vehicle while F is pressed.
  await page.evaluate(() => {
    const w = window as unknown as { __vehicles: { positions: () => Array<{ x: number; z: number }> }; __walk: { state: { x: number; z: number } } };
    (window as unknown as { __follow: number }).__follow = window.setInterval(() => {
      const p = w.__vehicles.positions()[0];
      if (!p) return;
      w.__walk.state.x = p.x + 1.2;
      w.__walk.state.z = p.z + 1.2;
    }, 10);
  });
  await page.waitForTimeout(1500);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("KeyF");
    await page.waitForTimeout(600);
    if (await page.evaluate(() => (window as unknown as { __walk: { ride: { on: boolean } } }).__walk.ride.on)) break;
  }
  await page.evaluate(() => window.clearInterval((window as unknown as { __follow: number }).__follow));
  const r = await page.evaluate(() => (window as unknown as { __walk: { ride: { on: boolean; cur: { id: string; kind: string } } } }).__walk.ride);
  expect(r.on).toBe(true);
  expect(r.cur.id).not.toBe("courier");
  await page.keyboard.down("KeyW");
  await page.waitForFunction(() => (window as unknown as { __walk: { ride: { state: { v: number } } } }).__walk.ride.state.v > 3, undefined, { timeout: 60_000 });
  await page.keyboard.up("KeyW");
  await page.screenshot({ path: "docs/review/ride-any.png" });
});
