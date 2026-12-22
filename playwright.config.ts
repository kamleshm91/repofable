import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// The headless shell Playwright installed on this machine; override with PW_CHROMIUM. WebGL runs on the software rasterizer.
const shell = process.env.PW_CHROMIUM ?? join(homedir(), "Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell");

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 240_000,
  workers: 1,
  use: {
    baseURL: process.env.HUD_BASE_URL ?? "http://localhost:3000",
    launchOptions: { executablePath: existsSync(shell) ? shell : undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] },
  },
  webServer: { command: "npm run dev", url: process.env.HUD_BASE_URL ?? "http://localhost:3000", reuseExistingServer: true, timeout: 120_000 },
});
