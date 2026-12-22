import type { MeshToonMaterial } from "three";
import { LOOKDEV } from "./lookdev";

const G = LOOKDEV.ground;
const v3 = (v: readonly number[]) => `vec3(${v.map((x) => x.toFixed(3)).join(", ")})`;
const flowerGlsl = LOOKDEV.ground.flowers.map((h) => {
  const n = parseInt(h.slice(1), 16);
  return `vec3(${((n >> 16) & 255) / 255}, ${((n >> 8) & 255) / 255}, ${(n & 255) / 255})`;
});

/**
 * Painted grass for a flat ground material (style brief defect 1): large patches that lean warm yellow-green or cool blue-green, softer mottling,
 * clover patches and small flowers, all from world position (no texture, nothing to tile). Lit areas are pushed warm and shadowed areas cool.
 * Fades to plain color when features are smaller than a pixel, so it never shimmers at a distance.
 */
export function paintGround(m: MeshToonMaterial): MeshToonMaterial {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGroundXZ;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvec4 gP = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\ngP = instanceMatrix * gP;\n#endif\nvGroundXZ = (modelMatrix * gP).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec2 vGroundXZ;
float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec2 p = vGroundXZ;
  float fw = max(fwidth(p.x), fwidth(p.y));
  float broad = gNoise(p * ${G.patchScale.toFixed(4)}) * 0.65 + gNoise(p * ${(G.patchScale * 2.7).toFixed(4)} + 17.0) * 0.35;
  vec3 tint = mix(${v3(G.cool)}, ${v3(G.warm)}, smoothstep(0.3, 0.7, broad));
  float mottle = gNoise(p * ${G.mottleScale.toFixed(4)} + 5.0);
  tint *= 0.9 + mottle * 0.2;
  // clover: darker, greener blobs with soft edges
  float cl = smoothstep(0.66, 0.74, gNoise(p * 0.32 + 40.0));
  tint = mix(tint, ${v3(G.clover)}, cl * 0.8);
  float fade = 1.0 - smoothstep(0.25, 0.9, fw);
  diffuseColor.rgb *= mix(vec3(1.0), tint, fade);
  // Pastel the base a little: the reference grass is soft, not neon.
  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), diffuseColor.rgb, 0.84);
  // flowers: a sparse grid of tiny dots, only on clover and only up close
  vec2 gp = p / 0.9;
  vec2 gi = floor(gp);
  vec2 gf = fract(gp) - 0.5 - (vec2(gHash(gi), gHash(gi + 7.0)) - 0.5) * 0.5;
  float on = step(0.93, gHash(gi + 3.0)) * cl;
  float dotm = (1.0 - smoothstep(0.045, 0.075, length(gf))) * on * (1.0 - smoothstep(0.02, 0.12, fw));
  float which = gHash(gi + 11.0);
  vec3 fc = which < 0.4 ? ${flowerGlsl[0]} : which < 0.7 ? ${flowerGlsl[1]} : which < 0.9 ? ${flowerGlsl[2]} : ${flowerGlsl[3]};
  diffuseColor.rgb = mix(diffuseColor.rgb, fc, dotm);
}`,
      )
      .replace(
        "#include <opaque_fragment>",
        `{
  // Split toning: shade leans cool blue-green, light leans warm yellow-green.
  float gl = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
  outgoingLight *= mix(vec3(0.88, 0.98, 1.1), vec3(1.07, 1.03, 0.92), smoothstep(0.25, 0.8, gl));
}
#include <opaque_fragment>`,
      );
  };
  return m;
}
