import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The page's foreground turns near-white under a dark OS theme (globals.css), so any light panel that does not set
 * its own text color becomes unreadable. These controls sit on a bright scene and must name a dark text color.
 */
describe("overlay controls name their own text color", () => {
  const bar = readFileSync("src/ui/ShareBar.tsx", "utf8");
  const navigation = readFileSync("src/ui/Navigation.tsx", "utf8");

  it("Share link and Save PNG are solid white with dark text", () => {
    const classes = bar.match(/const BUTTON = "([^"]*)"/)?.[1] ?? "";
    expect(classes).toMatch(/\bbg-white\b(?!\/)/);
    expect(classes).toMatch(/\btext-slate-900\b/);
    for (const label of ["Share link", "Save PNG"]) expect(bar).toContain(`className={BUTTON}>\n        ${label}\n`);
  });

  it("the search box has dark text and a readable placeholder", () => {
    const input = navigation.match(/<input[\s\S]*?className="([^"]*)"/)?.[1] ?? "";
    expect(input).toMatch(/\bbg-white\b(?!\/)/);
    expect(input).toMatch(/\btext-slate-900\b/);
    expect(input).toMatch(/placeholder:text-slate-[6-9]00/);
  });
});
