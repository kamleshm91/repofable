/**
 * Look-dev: the single source of truth for the walk world's look (style lock v1, tag `style-lock-v1`).
 * Palette, light rig, fog, sky, post settings and material presets live here; other modules import from this file.
 * The values below are today's look, frozen: change them only to fix a defect from the style brief, and say so in docs/decisions.md.
 */

export const LOOKDEV = {
  palette: {
    grass: ["#7FD639", "#62C437", "#9CE85A"],
    stone: ["#E9D5A5", "#DCC48C"],
    water: ["#6EC6E8", "#4FA8D1"],
    skyDay: { top: "#3C9BF0", horizon: "#CFEBFF" },
    skyNight: { top: "#1B2145", horizon: "#3B2F63" },
    wood: ["#B9835A", "#8F5E3C"],
    wallPastels: ["#F6E3C4", "#F2C9C0", "#CFE3F2", "#D8EBC9", "#F5DFA6", "#E4D3F0"],
    /** Cream plaster walls; the roof carries the color (and the language), as in the reference town. */
    plaster: ["#FBF0D9", "#F6E4C2", "#FFF7E6"],
    roofTones: ["#E0402C", "#2F78E0", "#FF9A1F", "#9A4FBF", "#1FB5A8", "#A8582E", "#FFCC1F"],
    /** Softer, varied greens: yellow-green, leaf, sea-green and olive-free blue-green (defect 4: neon blobs). */
    foliage: ["#6DBB45", "#4FA95A", "#8CC84B", "#3E9B6B", "#A3C94F", "#5BB24A"],
    signal: { construction: "#F29E38", warning: "#E5484D", new: "#6AD07A" },
    sun: "#FFE6B3",
    windowGlow: "#FFF4DC",
  },
  /**
   * Buildings (style brief section 2, defect 2): saturated terracotta, teal, blue, mustard, plum and poppy roofs, pastel peach, butter,
   * coral, mint, sky and lilac walls. No khaki, olive or black (npm run audit:palette). The language picks the roof family
   * (readable from above), each top-level district has a signature accent, and neighbours never share a roof and wall.
   */
  buildings: {
    roofs: ["#D2562F", "#1FA39A", "#2F6FD0", "#E3A21A", "#8A3F9E", "#E0402C"],
    walls: ["#F8CBA8", "#FBE59A", "#F4A596", "#BDE8CC", "#B9DDF4", "#E0CFF2"],
    /** Roof index for each language: javascript mustard, typescript blue, tsx plum, python teal, other terracotta. */
    languageRoof: { javascript: 3, typescript: 2, tsx: 4, python: 1, other: 0 },
  },
  /** Vehicles: saturated hand-painted bodies (one per colorway), trim and creature coats. All chosen to pass the palette scan. */
  vehicles: {
    bodies: ["#E0402C", "#2F78E0", "#FF9A1F", "#9A4FBF", "#1FB5A8", "#F2B632"],
    trims: ["#FFF1D0", "#FFE6A8", "#FFF7E6", "#FFD9E4", "#D9F2FF", "#FFF1D0"],
    wood: "#B9835A",
    darkWood: "#8F5E3C",
    wheel: "#6B4226",
    metal: "#8A93A8",
    canopy: ["#FFFFFF", "#E0402C"],
    donkey: "#A99A9D",
    horses: ["#A8582E", "#F4EFE4", "#5A3A28", "#D9A05B"],
    skin: "#F6C79A",
    hair: ["#6B3A1E", "#2B1B14", "#D9A05B", "#B8442C"],
    hats: ["#1FB5A8", "#E0402C", "#F2B632", "#2F78E0"],
    clothes: ["#E0402C", "#2F78E0", "#FF9A1F", "#9A4FBF", "#1FB5A8", "#F2D14A", "#E87AA6", "#5FB04A"],
    eye: "#2B1B14",
    lamp: "#FFD36B",
  },
  /** Light rig: hemisphere sky/ground fill plus one directional key (day and night ends; the clock blends between them). */
  light: {
    hemiIntensity: { day: 1.55, night: 1.5 },
    /** Warm ground bounce under the hemisphere (defect 3: shadows were as dark as 0.008 luma; ground bounce and sky fill lift them). */
    bounceDay: "#C9DB72",
    /** Cool rim light from behind, no shadows: separates roofs and the courier from the background. */
    rim: { color: "#9CC4FF", day: 0.6, night: 0.45, height: 24, distance: 60 },
    sunIntensity: { day: 2.4, night: 1.0 },
    nightSky: "#7C8CD8",
    nightGround: "#3E5A7A",
    nightSun: "#9DB4FF",
    duskSun: "#FF9A4A",
    duskHorizon: "#FF9A62",
    duskSkyTop: "#7A5FB0",
    nightCloud: "#5C6C9A",
    duskCloud: "#FFC29A",
    windowGlowNight: 1.6,
    shadow: { radius: 4, biasWalk: -0.0008, normalBiasWalk: 0.3, biasOrbit: -0.0004, normalBiasOrbit: 0.05, walkExtent: 45 },
  },
  /** Ground paint (defect 1): large painterly patches, clover and flowers, soil verge along paths. */
  ground: {
    warm: [1.1, 1.05, 0.82],
    cool: [0.8, 1.0, 1.12],
    patchScale: 0.022,
    mottleScale: 0.11,
    clover: [0.86, 1.02, 0.84],
    flowers: ["#FFFFFF", "#FFD84A", "#FF8FB5", "#B79BFF"],
    soil: "#A98458",
  },
  fog: { near: 170, far: 640 },
  sky: { domeRadius: 1200 },
  /** Post chain (walk and orbit): ambient occlusion, god rays, bloom, tone mapping, split-tone grade, vignette. */
  post: {
    ao: { radius: 5, distanceFalloff: 1.5, intensity: 2.2, color: "#6B4A3A" },
    godRays: { samples: 36, density: 0.92, decay: 0.93, weight: 0.32, exposure: 0.45, clampMax: 0.9 },
    bloom: { intensity: 0.45, luminanceThreshold: 0.86 },
    vignette: { offset: 0.32, darkness: 0.32 },
    grade: {
      shadowDay: "#7A84E8",
      shadowNight: "#4A62C8",
      shadowDusk: "#8A5CB8",
      highlightDay: "#FFD79A",
      highlightNight: "#9DB4FF",
      highlightDusk: "#FF9650",
    },
  },
  /** Material presets shared by the kit and props. */
  materials: {
    toonRamp: "smooth",
    cutaway: "#ffffff",
  },
} as const;

export type Lookdev = typeof LOOKDEV;
