/*
 * Fixed-camera screenshots of the walk world (S0 style baseline and every later review round).
 * Usage: tsx scripts/shots.ts <outDir> [name ...]
 * Needs the dev server on HUD_BASE_URL (default http://localhost:3000). Software GL: use for look, never for fps.
 */
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const BASE = process.env.HUD_BASE_URL ?? "http://localhost:3000";
/** Any repo works (REPO=https://github.com/owner/name); the default is just one cached small repo. */
const REPO = process.env.REPO ?? "https://github.com/pallets/flask";
const shell = process.env.PW_CHROMIUM ?? join(homedir(), "Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell");

export interface Shot {
  name: string;
  /** Courier position and yaw (the third-person camera follows). */
  p: [number, number];
  r: number;
  hour: number;
  aerial?: boolean;
  /** Set the courier's position directly after load (the p= link can land on a blocked spot). */
  tp?: boolean;
}

export const SHOTS: Shot[] = [
  { name: "street-a", p: [26, -30], r: 0, hour: 10 },
  { name: "street-b", p: [-100, 11], r: 1.57, hour: 11 },
  { name: "street-c", p: [122, 110], r: 0, hour: 12 },
  { name: "street-d", p: [26, 120], r: 3.14, hour: 15 },
  { name: "plaza", p: [26, 23], r: 0, hour: 10.5 },
  { name: "aerial", p: [26, 23], r: 0, hour: 11, aerial: true },
  { name: "dusk-a", p: [26, -30], r: 0, hour: 18.3 },
  { name: "dusk-b", p: [26, 23], r: 0.6, hour: 18.6 },
  // S6 review spots: the other eight of the sixteen.
  { name: "east-lane", p: [292, -129], r: 1.5708, hour: 11 },
  { name: "east-lane-dusk", p: [292, -129], r: 1.5708, hour: 18.4 },
  { name: "pier", p: [0, 252], r: 0, hour: 12 },
  { name: "harbor-aerial", p: [0, 262], r: 0, hour: 15, aerial: true },
  { name: "market-low", p: [0, 20], r: 3.14, hour: 13 },
  { name: "plaza-night", p: [0, 14], r: 0, hour: 22 },
  { name: "east-street", p: [160, 20], r: 1.57, hour: 9 },
  { name: "west-street", p: [-150, -60], r: 4.7, hour: 16 },
];

async function main() {
  const [out = "docs/baseline/style", ...only] = process.argv.slice(2);
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    executablePath: existsSync(shell) ? shell : undefined,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  for (const s of SHOTS.filter((x) => only.length === 0 || only.includes(x.name))) {
    const page = await browser.newPage({ viewport: { width: 1470, height: 800 } });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`${BASE}/?walk=1&debug=1&quality=${process.env.Q ?? "medium"}&repo=${REPO}&p=${s.p[0]},${s.p[1]}&r=${s.r}`);
    await page.waitForSelector('[data-hud="chip"]', { timeout: 240_000 });
    // Wait until the streamed town around the courier has finished loading, so shots do not depend on frame rate.
    await page.waitForFunction(() => { const w = (window as unknown as { __walk?: { state: unknown } & { stats?: { pending: number; kitLots: number } } }).__walk as unknown as { stats: { pending: number; kitLots: number } } | undefined; return !!w && w.stats.pending === 0 && w.stats.kitLots > 0; }, undefined, { timeout: 120_000 });
    await page.waitForTimeout(2500);
    // Pin the clock: the cycle keeps running, so set it right before the shot.
    await page.evaluate((h) => {
      const w = (window as unknown as { __walk: { hour: { tod: number } } }).__walk;
      w.hour.tod = h;
    }, s.hour);
    if (s.tp) await page.evaluate(([x, z, r]) => { const w = (window as unknown as { __walk: { state: { x: number; z: number; yaw: number; facing: number } } }).__walk.state; w.x = x; w.z = z; w.yaw = r; w.facing = r; }, [s.p[0], s.p[1], s.r]);
    if (s.aerial) await page.keyboard.press("KeyV");
    await page.waitForTimeout(3500);
    await page.screenshot({ path: join(out, `${s.name}.png`) });
    console.log(s.name, errors.length ? `ERRORS ${errors.join(" | ")}` : "ok");
    await page.close();
  }
  await browser.close();
}
void main();
