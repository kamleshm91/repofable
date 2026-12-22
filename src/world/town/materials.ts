import { Color, DataTexture, LinearFilter, MeshBasicMaterial, MeshStandardMaterial, RGBAFormat, SRGBColorSpace, UnsignedByteType, Vector2, Vector4, type Material, type Texture, type WebGLProgramParametersWithUniforms } from "three";
import type { CSM } from "three/examples/jsm/csm/CSM.js";
import type { TerrainField } from "@/lib/town/heightfield";

/*
 * Materials of the look-dev town (D-060). Every one is a MeshStandardMaterial (PBR) patched through onBeforeCompile, then registered with CSM
 * (cascaded shadows). Nothing is a flat colour: walls carry painted stucco with a dirt and moss gradient near the ground, roofs barrel tiles,
 * the terrain blends five painted ground textures through the splat map with large-scale colour variation, glass glows from its own switch-on hour.
 */

/** Shared, per-frame uniforms: the look writes them, every material reads them. */
export const shared = {
  uWindows: { value: 0 },
  uLamp: { value: 0 },
  uSunV: { value: [0, 1, 0] as [number, number, number] },
  uWarm: { value: new Color("#ffc878") },
};

type Patch = (shader: WebGLProgramParametersWithUniforms) => void;
/** CSM first (it replaces onBeforeCompile), then our patch on top. */
function register(m: Material, csm: CSM, key: string, patch: Patch): void {
  csm.setupMaterial(m);
  const csmCompile = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    csmCompile.call(m, shader, renderer);
    patch(shader);
  };
  m.customProgramCacheKey = () => key;
}

const GROUND_DIRT = /* glsl */ `
  float dirt = 1.0 - smoothstep(0.0, 1.7, vH);
  float nz = texture2D(map, vMapUv * 0.37 + 0.31).g;
  diffuseColor.rgb *= mix(1.0, 0.55 + 0.2 * nz, dirt);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.24, 0.08), dirt * smoothstep(0.55, 0.85, nz) * 0.35);
`;

export interface SurfaceTextures {
  stucco: { map: Texture; normalMap: Texture };
  tiles: { map: Texture; normalMap: Texture };
}

export function wallMaterial(csm: CSM, t: SurfaceTextures): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, map: t.stucco.map, normalMap: t.stucco.normalMap, roughness: 0.92, metalness: 0 });
  register(m, csm, "wall", (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aH;\nvarying float vH;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvH = aH;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vH;").replace("#include <map_fragment>", `#include <map_fragment>\n${GROUND_DIRT}`);
  });
  return m;
}

export function trimMaterial(csm: CSM, t: SurfaceTextures): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, map: t.stucco.map, roughness: 0.85 });
  register(m, csm, "trim", (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aH;\nvarying float vH;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvH = aH;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vH;").replace("#include <map_fragment>", `#include <map_fragment>\n${GROUND_DIRT}`);
  });
  return m;
}

export function roofMaterial(csm: CSM, t: SurfaceTextures): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, map: t.tiles.map, normalMap: t.tiles.normalMap, roughness: 0.7 });
  m.normalScale = new Vector2(1.2, 1.2);
  register(m, csm, "roof", () => undefined);
  return m;
}

/** Window and belfry glass: dark and glossy by day with a faint warm interior; each window switches on at its own hour (aGlow against uWindows). */
export function glassMaterial(csm: CSM): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: "#2a4a63", roughness: 0.06, metalness: 0.35, envMapIntensity: 1.6 });
  register(m, csm, "glass", (s) => {
    s.uniforms.uWindows = shared.uWindows;
    s.uniforms.uWarm = shared.uWarm;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aGlow;\nvarying float vGlow;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vGlow;\nuniform float uWindows;\nuniform vec3 uWarm;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        float lit = vGlow > 1.5 ? 1.0 : step(vGlow, uWindows);
        totalEmissiveRadiance += uWarm * (0.12 + lit * (vGlow > 1.5 ? 2.2 : 3.2));
        diffuseColor.rgb = mix(diffuseColor.rgb, uWarm * 0.6, lit * 0.6);`);
  });
  return m;
}

/** Leaves: painted gradient (darker below, sun-yellow on top) and a fake translucency, so foliage glows when lit from behind. */
export function foliageMaterial(csm: CSM): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: "#ffffff", roughness: 0.78 });
  register(m, csm, "foliage", (s) => {
    s.uniforms.uSunV = shared.uSunV;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vON;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvON = normal;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vON;\nuniform vec3 uSunV;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        diffuseColor.rgb *= mix(0.6, 1.12, vON.y * 0.5 + 0.5);
        diffuseColor.rgb += vec3(0.05, 0.04, 0.0) * max(vON.y, 0.0);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        float tr = max(0.0, dot(-normal, normalize(uSunV)));
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.85, 0.35) * tr * 0.3;`);
  });
  return m;
}

export function plainMaterial(csm: CSM, color: string, roughness = 0.85, map?: Texture): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color, roughness, map });
  register(m, csm, `plain:${color}:${map ? 1 : 0}`, () => undefined);
  return m;
}

export function picketMaterial(csm: CSM, mask: Texture): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: mask, alphaTest: 0.5, roughness: 0.8, side: 2 });
  register(m, csm, "picket", () => undefined);
  return m;
}

/** Unlit so the bulb glows whatever the light does; the driver scales its colour above 1 so bloom picks it up. */
export function lampMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({ color: "#3a3028" });
}

/** The splat map as two RGBA8 textures (road, cobble, grass, dirt) and (sand, wetSand, rock, moss), plus the terrain material that blends five ground textures. */
export function splatTextures(field: TerrainField): [DataTexture, DataTexture] {
  const n = field.sx * field.sz;
  const a = new Uint8Array(n * 4);
  const b = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 4; k++) {
      a[i * 4 + k] = field.splat[i * 8 + k];
      b[i * 4 + k] = field.splat[i * 8 + 4 + k];
    }
  }
  const mk = (d: Uint8Array) => {
    const t = new DataTexture(d, field.sx, field.sz, RGBAFormat, UnsignedByteType);
    t.magFilter = LinearFilter;
    t.minFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  return [mk(a), mk(b)];
}

export interface GroundTextures {
  grass: Texture;
  cobble: Texture;
  road: Texture;
  dirt: Texture;
  sand: Texture;
}

export function terrainMaterial(csm: CSM, field: TerrainField, ground: GroundTextures): MeshStandardMaterial {
  const [sa, sb] = splatTextures(field);
  const m = new MeshStandardMaterial({ color: "#ffffff", roughness: 0.95 });
  const rect = new Vector4(field.minX, field.minZ, field.sx * field.sCell, field.sz * field.sCell);
  register(m, csm, "terrain", (s) => {
    Object.assign(s.uniforms, { uSplatA: { value: sa }, uSplatB: { value: sb }, uRect: { value: rect }, tGrass: { value: ground.grass }, tCobble: { value: ground.cobble }, tRoad: { value: ground.road }, tDirt: { value: ground.dirt }, tSand: { value: ground.sand } });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vXZ;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvXZ = (modelMatrix * vec4(position, 1.0)).xz;");
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vXZ;
        uniform sampler2D uSplatA, uSplatB, tGrass, tCobble, tRoad, tDirt, tSand;
        uniform vec4 uRect;
        vec3 twoScale(sampler2D t, vec2 p, float s) { return mix(texture2D(t, p / s).rgb, texture2D(t, p / (s * 3.7) + 0.5).rgb, 0.45); }`,
      )
      .replace(
        "#include <map_fragment>",
        `vec2 sp = (vXZ - uRect.xy) / uRect.zw;
        vec4 wa = texture2D(uSplatA, sp) ;
        vec4 wb = texture2D(uSplatB, sp);
        float lo = texture2D(tGrass, vXZ / 173.0).g;       // very large scale colour drift
        float lo2 = texture2D(tDirt, vXZ / 91.0 + 0.3).r;
        vec3 grass = twoScale(tGrass, vXZ, 5.0) * vec3(0.66, 0.92, 0.5);
        grass = mix(grass, grass * vec3(1.18, 1.05, 0.62), smoothstep(0.35, 0.7, lo));          // sun-dried patches
        grass = mix(grass, grass * vec3(0.78, 1.0, 0.9), smoothstep(0.4, 0.8, lo2));            // cool shaded patches
        vec3 cobble = twoScale(tCobble, vXZ, 4.0);
        vec3 road = twoScale(tRoad, vXZ, 3.5) * vec3(1.0, 0.93, 0.82);
        vec3 dirt = twoScale(tDirt, vXZ, 3.0);
        // the riverbed photo is dark mud; keep only its grain and tint it as sunlit sand
        float sandGrain = dot(twoScale(tSand, vXZ, 6.0), vec3(0.333));
        vec3 sand = vec3(1.0, 0.78, 0.44) * (0.85 + sandGrain * 1.9);
        vec3 wet = sand * 0.62 * vec3(0.95, 0.92, 0.95);
        vec3 rock = twoScale(tSand, vXZ * 0.6, 7.0) * vec3(0.8, 0.75, 0.7);
        vec3 moss = grass * vec3(0.7, 0.85, 0.55);
        vec3 col = wa.r * road + wa.g * cobble + wa.b * grass + wa.a * dirt + wb.r * sand + wb.g * wet + wb.b * rock + wb.a * moss;
        diffuseColor.rgb *= col;
        // painted-in warm light near cobbles and roads would double count: keep the splat colour as is`,
      )
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.32, wb.g) ;`);
  });
  return m;
}

export const SRGB = SRGBColorSpace;
