/* tsx scripts/gallery.ts out.png [colorway] [parked] — screenshot of /dev/vehicles. */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
const [out, cw = "0", parked = "0"] = process.argv.slice(2);
const shell = process.env.PW_CHROMIUM ?? join(homedir(), "Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell");
void (async () => {
  const b = await chromium.launch({ executablePath: existsSync(shell) ? shell : undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const page = await b.newPage({ viewport: { width: 1600, height: 560 } });
  page.on("pageerror", (e) => console.log("PAGEERROR", String(e)));
  page.on("console", (m) => m.type() === "error" && console.log("CONSOLE", m.text().slice(0, 200)));
  await page.goto(`http://localhost:3000/dev/vehicles?cw=${cw}&parked=${parked}`);
  await page.waitForTimeout(6000);
  await page.screenshot({ path: out });
  await b.close();
})();
