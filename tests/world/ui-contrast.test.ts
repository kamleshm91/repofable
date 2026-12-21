import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The page's foreground turns near-white under a dark OS theme (globals.css), so any light panel that does not set
 * its own text color becomes unreadable. These controls sit on a bright scene and must name a dark text color.
 */
describe("overlay controls name their own text color", () => {
  const timeline = readFileSync("src/ui/Timeline.tsx", "utf8");
  const navigation = readFileSync("src/ui/Navigation.tsx", "utf8");

  it("History, Share link and Save PNG are solid white with dark text", () => {
    for (const label of ["⏱ History", "Share link", "Save PNG"]) {
      const at = timeline.indexOf(`>\n          ${label}\n`);
      expect(at, label).toBeGreaterThan(0);
      const start = timeline.lastIndexOf('className="', at);
      const classes = timeline.slice(start, timeline.indexOf('"', start + 11));
      expect(classes, label).toMatch(/\bbg-white\b(?!\/)/);
      expect(classes, label).toMatch(/\btext-slate-900\b/);
    }
  });

  it("the search box has dark text and a readable placeholder", () => {
    const input = navigation.match(/<input[\s\S]*?className="([^"]*)"/)?.[1] ?? "";
    expect(input).toMatch(/\bbg-white\b(?!\/)/);
    expect(input).toMatch(/\btext-slate-900\b/);
    expect(input).toMatch(/placeholder:text-slate-[6-9]00/);
  });
});
