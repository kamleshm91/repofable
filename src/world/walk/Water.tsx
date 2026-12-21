"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Color, ShaderMaterial } from "three";
import type { IslandPlan } from "../island";
import { hour } from "../daynight";
import { setWaterUniforms } from "./sceneUtils";

const WATER_Y = -1.0;

const VERT = "varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }";

/** Rounded-rectangle distance, the same maths as `islandDistance`, so foam hugs the real shore. */
const FRAG = `
uniform float uTime; uniform vec4 uIsland; uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uFog; uniform vec2 uFogRange; uniform float uNight;
varying vec3 vWorld;
float islandDist(vec2 p) {
  vec2 q = max(abs(p) - (uIsland.xy - vec2(uIsland.z)), 0.0);
  return max(max(length(q) - uIsland.z, abs(p.x) - uIsland.x), abs(p.y) - uIsland.y);
}
void main() {
  vec2 p = vWorld.xz;
  float d = max(islandDist(p), 0.0);
  float depth = smoothstep(0.0, 45.0, d);
  vec3 col = mix(uShallow, uDeep, depth);
  // Slow crossing ripples as light bands.
  float r = sin(p.x * 0.35 + uTime * 0.8 + sin(p.y * 0.21 + uTime * 0.5) * 2.0) * sin(p.y * 0.3 - uTime * 0.6 + sin(p.x * 0.17) * 2.0);
  col += (smoothstep(0.55, 0.95, r) * 0.16) * (1.0 - depth * 0.5);
  // Foam: a wobbling white band that breathes against the shore.
  float wob = sin(p.x * 0.5 + uTime) * 0.35 + sin(p.y * 0.45 - uTime * 0.8) * 0.35;
  float edge = 2.2 + sin(uTime * 1.3 + d * 0.8) * 0.5 + wob;
  float foam = smoothstep(edge, edge - 0.9, d) * 0.85 + smoothstep(0.35, 0.0, d) * 0.4;
  col = mix(col, vec3(1.0), clamp(foam, 0.0, 1.0));
  col *= mix(1.0, 0.32, uNight);
  float dist = distance(vWorld, cameraPosition);
  float f = smoothstep(uFogRange.x, uFogRange.y, dist);
  gl_FragColor = vec4(mix(col, uFog, f), 1.0);
#include <colorspace_fragment>
}`;

/** Turquoise water with drifting ripples and foam along the island's shore. A single quad; all the motion is in the shader. */
export function Water({ plan, fogRange }: { plan: IslandPlan; fogRange: [number, number] }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: {
          uTime: { value: 0 },
          uIsland: { value: [plan.width / 2, plan.depth / 2, plan.radius, 0] },
          uShallow: { value: new Color("#7FD8EA") },
          uDeep: { value: new Color("#3F9FD0") },
          uFog: { value: new Color("#BFE6FF") },
          uFogRange: { value: fogRange },
          uNight: { value: 0 },
        },
      }),
    [plan, fogRange],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ clock }) => {
    setWaterUniforms(material, clock.elapsedTime, hour.night, hour.look.fog);
  });
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, WATER_Y, 0]} frustumCulled={false} renderOrder={-250}>
      <planeGeometry args={[plan.waterHalf * 2, plan.waterHalf * 2]} />
      <primitive object={material} attach="material" />
    </mesh>
  );
}
