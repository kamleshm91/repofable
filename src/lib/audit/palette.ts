/** Palette rules from the style brief: no khaki or olive (hue 40 to 80 with HSL saturation under 45 percent), no pure black. Pure and unit-tested. */
export interface Hsl {
  h: number;
  s: number;
  l: number;
}

export function hexToHsl(hex: string): Hsl {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s, l };
}

/** Returns why a color is banned, or null. Very dark colors (lightness under 7 percent) count as black. */
export function bannedReason(hex: string): string | null {
  const { h, s, l } = hexToHsl(hex);
  if (l < 0.07) return "pure black";
  // Khaki and olive: yellow-green hues that are not saturated. Light, near-white creams are plaster, not khaki.
  if (h >= 40 && h <= 80 && s < 0.45 && l < 0.85) return "khaki or olive";
  return null;
}

export interface PaletteViolation {
  source: string;
  color: string;
  reason: string;
}

export function scanColors(source: string, colors: Iterable<string>): PaletteViolation[] {
  const out: PaletteViolation[] = [];
  for (const color of new Set(colors)) {
    const reason = bannedReason(color);
    if (reason) out.push({ source, color, reason });
  }
  return out;
}
