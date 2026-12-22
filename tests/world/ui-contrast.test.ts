import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The page's foreground turns near-white under a dark OS theme (globals.css), so any light panel that does not set
 * its own text color becomes unreadable. These controls sit on a bright scene and must name a dark text color.
 */
const read = (f: string) => readFileSync(`src/ui/hud/${f}`, "utf8");

describe("overlay controls name their own text color", () => {
  it("the location chip is light with dark text", () => {
    const chip = read("GameHud.tsx").match(/data-hud="chip"[\s\S]*?className="([^"]*)"/)?.[1] ?? "";
    expect(chip).toMatch(/\bbg-white\/\d+/);
    expect(chip).toMatch(/\btext-slate-900\b/);
  });

  it("the pause menu panel is solid white with dark text", () => {
    const panel = read("PauseMenu.tsx").match(/className="(flex max-h[^"]*)"/)?.[1] ?? "";
    expect(panel).toMatch(/\bbg-white\b(?!\/)/);
    expect(panel).toMatch(/\btext-slate-900\b/);
  });

  it("the search palette input has dark text and a readable placeholder", () => {
    const input = read("CommandPalette.tsx").match(/<input[\s\S]*?className="([^"]*)"/)?.[1] ?? "";
    expect(input).toMatch(/\btext-slate-900\b/);
    expect(input).toMatch(/placeholder:text-slate-[5-9]00/);
  });
});
