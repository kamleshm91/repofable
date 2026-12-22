/* Quick look at the vehicles: [REPO=https://github.com/owner/name] tsx scripts/vshot.ts out.png x z yaw [hour] — waits, prints __vehicles debug numbers. Any repo works. */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
const [out, x, z, r, hr = "11"] = process.argv.slice(2);
const shell = process.env.PW_CHROMIUM ?? join(homedir(), "Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell");
void (async () => {
  const b = await chromium.launch({ executablePath: existsSync(shell) ? shell : undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const page = await b.newPage({ viewport: { width: 1470, height: 800 } });
  page.on("pageerror", (e) => console.log("PAGEERROR", String(e)));
  page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && console.log("CONSOLE", m.text().slice(0, 200)));
  await page.goto(`http://localhost:3000/?walk=1&debug=1&quality=${process.env.Q ?? "medium"}&repo=${process.env.REPO ?? "https://github.com/pallets/flask"}&p=${x},${z}&r=${r}${process.env.EXTRA ?? ""}`);
  await page.waitForSelector('[data-hud="chip"]', { timeout: 240_000 });
  await page.waitForTimeout(7000);
  await page.evaluate((h) => ((window as unknown as { __walk: { hour: { tod: number } } }).__walk.hour.tod = h), Number(hr));
  if (process.env.KEYS) for (const k of process.env.KEYS.split(",")) { await page.keyboard.press(k); await page.waitForTimeout(1200); }
  else await page.keyboard.press("F3");
  await page.waitForTimeout(3000);
  if (process.env.CRUISER) {
    // Park the courier near a cruising boat (look-dev for the harbor).
    await page.evaluate((i) => {
      const w = window as unknown as { __walk: { harborDebug: { cruisers: Array<{ x: number; z: number }> }; state: { x: number; z: number } } };
      const id = setInterval(() => { const c = w.__walk.harborDebug.cruisers[Number(i)]; if (c) { w.__walk.state.x = c.x + 14; w.__walk.state.z = c.z - 18; } }, 8);
      setTimeout(() => clearInterval(id), 5000);
    }, process.env.CRUISER);
    await page.waitForTimeout(1500);
  }
  if (process.env.KIND) {
    // Chase the nearest vehicle of a kind: keep the courier a few units beside it for two seconds.
    await page.evaluate(([kind, dist]) => {
      const w = window as unknown as { __vehicles: { positions: () => Array<{ x: number; z: number; kind: string }> }; __walk: { state: { x: number; z: number; yaw: number; vx: number; vz: number } } };
      const id = setInterval(() => {
        const t = w.__vehicles.positions().find((p) => p.kind === kind);
        if (!t) return;
        const st = w.__walk.state;
        st.x = t.x + Number(dist) * 0.6;
        st.z = t.z + Number(dist);
        st.yaw = Math.atan2(-(t.x - st.x), -(t.z - st.z)) * -1 + Math.PI;
        st.yaw = Math.atan2(st.x - t.x, st.z - t.z);
      }, 8);
      setTimeout(() => clearInterval(id), 4000);
    }, [process.env.KIND, process.env.DIST ?? "7"]);
    await page.waitForTimeout(1500);
  }
  console.log("HALL", JSON.stringify(await page.evaluate(() => (window as unknown as { __walk: { hall: unknown } }).__walk.hall)));
  console.log("HARBOR", JSON.stringify(await page.evaluate(() => { const h = (window as unknown as { __walk: { harbor: { pier: unknown; boats: unknown[] } } }).__walk.harbor; return { pier: h.pier, boats: h.boats.length }; })));
  console.log(JSON.stringify(await page.evaluate(() => { const v = (window as unknown as { __vehicles?: { debug: unknown } }).__vehicles; return v ? { ...(v.debug as object), list: (v.debug as { list: unknown[] }).list.slice(0, 6) } : null; })));
  console.log(JSON.stringify(await page.evaluate(() => (window as unknown as { __renderStats?: unknown }).__renderStats)));
  await page.screenshot({ path: out });
  if (process.env.ISSUE) { await page.getByText(/Issue/).first().click().catch(() => undefined); await page.waitForTimeout(800); console.log("ISSUE", (await page.evaluate(() => document.querySelector("nextjs-portal")?.shadowRoot?.textContent ?? "")).slice(0, 900)); }
  await b.close();
})();
