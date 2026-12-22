import { Color, DataTexture, FloatType, LinearFilter, Mesh, PlaneGeometry, RedFormat, ShaderMaterial, Vector3 } from "three";
import type { Look } from "@/lib/town/colorScript";
import type { TownPlan } from "@/lib/town/types";

/*
 * The sea: one plane, one shader. Depth comes from the plan's shoreline (a 1D texture of shoreZ over x) and the
 * seabed slope used by the heightfield, so the colour gradient and the foam line follow the real coast.
 * Output is linear HDR; the post chain tone maps.
 */

export const SEABED_SLOPE = 5 / 46; // metres of depth per metre beyond the waterline (matches terrain.ts)
const TEX_W = 512;
const X_MIN = -500;
const X_MAX = 500;

const VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform sampler2D uShore;
uniform float uTime;
uniform vec3 uCam;
uniform vec3 uSunDir, uSunColor, uSkyTop, uSkyHorizon, uFog;
uniform float uSunPower, uFogDensity, uLight, uSlope, uXMin, uXMax, uLamps;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }

vec3 waves(vec2 p, float t) {
  // gentle swell plus fine ripples; returns a perturbed normal
  vec2 g = vec2(0.0);
  g += vec2(cos(p.x*0.11 + t*0.7), 0.0) * 0.035;
  g += vec2(cos(p.x*0.05 + p.y*0.07 + t*0.5), cos(p.x*0.05 + p.y*0.07 + t*0.5)*1.4) * 0.03;
  float n1 = noise(p*0.9 + vec2(t*0.35, t*0.2));
  float n2 = noise(p*2.3 - vec2(t*0.4, t*0.1));
  g += vec2(n1 - 0.5, n2 - 0.5) * 0.16;
  return normalize(vec3(-g.x, 1.0, -g.y));
}

void main() {
  float u = clamp((vWorld.x - uXMin) / (uXMax - uXMin), 0.0, 1.0);
  float shoreZ = texture2D(uShore, vec2(u, 0.5)).r;
  float depth = max(0.0, (vWorld.z - shoreZ) * uSlope);
  vec3 V = normalize(uCam - vWorld);
  vec3 N = waves(vWorld.xz, uTime);
  // flatten the ripples with distance so the far sea does not shimmer
  float dist = length(uCam - vWorld);
  N = normalize(mix(N, vec3(0.0, 1.0, 0.0), clamp(dist / 700.0, 0.0, 0.85)));
  vec3 R = reflect(-V, N);
  float fres = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  fres = clamp(fres * 1.25, 0.04, 0.95);

  float ry = max(R.y, 0.0);
  vec3 sky = mix(uSkyHorizon, uSkyTop, pow(ry, 0.55));
  float sunSpec = pow(max(dot(R, uSunDir), 0.0), 700.0) * 6.0 + pow(max(dot(R, uSunDir), 0.0), 60.0) * 0.35;
  vec3 reflected = sky + uSunColor * sunSpec;

  vec3 shallow = vec3(0.16, 0.62, 0.62);
  vec3 deep = vec3(0.02, 0.17, 0.33);
  float k = smoothstep(0.0, 9.0, depth);
  vec3 body = mix(shallow, deep, k) * (0.25 + uLight);
  // light bouncing up through very shallow water shows the sand
  body = mix(vec3(0.55, 0.7, 0.55) * (0.08 + uLight * 0.55), body, smoothstep(0.0, 0.7, depth));

  vec3 col = mix(body, reflected, fres);

  // foam: a wave front that runs in and out, plus a thin line where the water ends
  float wob = 0.5 + 0.5 * sin(uTime * 0.8 + vWorld.x * 0.045 + noise(vWorld.xz * 0.2) * 3.0);
  float front = 0.55 + wob * 1.6;
  float edge = abs(depth - front);
  float lace = noise(vWorld.xz * 1.7 + uTime * 0.1);
  float foam = smoothstep(0.32, 0.0, edge) * smoothstep(0.35, 0.8, lace) * (1.0 - wob * 0.5);
  foam += smoothstep(0.22, 0.0, depth) * 0.85;
  foam = clamp(foam, 0.0, 1.0);
  col = mix(col, vec3(1.0, 0.98, 0.94) * (0.35 + uLight * 1.1), foam);

  float alpha = clamp(smoothstep(0.0, 0.35, depth) + foam, 0.0, 1.0);
  float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist * 1.4427);
  col = mix(col, uFog, clamp(f, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
}`;

export interface Sea {
  mesh: Mesh;
  set(look: Look, camera: Vector3, time: number): void;
}

export function makeSea(plan: TownPlan): Sea {
  const data = new Float32Array(TEX_W);
  for (let i = 0; i < TEX_W; i++) data[i] = plan.coast.shoreZ(X_MIN + (i / (TEX_W - 1)) * (X_MAX - X_MIN));
  const tex = new DataTexture(data, TEX_W, 1, RedFormat, FloatType);
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uShore: { value: tex }, uTime: { value: 0 }, uCam: { value: new Vector3() },
      uSunDir: { value: new Vector3(0, 1, 0) }, uSunColor: { value: new Color() }, uSkyTop: { value: new Color() }, uSkyHorizon: { value: new Color() }, uFog: { value: new Color() },
      uSunPower: { value: 1 }, uFogDensity: { value: 0.001 }, uLight: { value: 1 }, uSlope: { value: SEABED_SLOPE }, uXMin: { value: X_MIN }, uXMax: { value: X_MAX }, uLamps: { value: 0 },
    },
  });
  const mesh = new Mesh(new PlaneGeometry(8000, 8000, 1, 1).rotateX(-Math.PI / 2), mat);
  mesh.position.set(0, 0, plan.coast.promenadeZ + 4000 - 30);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return {
    mesh,
    set(look, camera, time) {
      const u = mat.uniforms;
      u.uTime.value = time;
      u.uCam.value.copy(camera);
      u.uSunDir.value.set(...look.sunDir);
      u.uSunColor.value.set(look.sunColor).multiplyScalar(Math.min(1, look.sunIntensity));
      u.uSkyTop.value.set(look.skyTop);
      u.uSkyHorizon.value.set(look.skyHorizon);
      u.uFog.value.set(look.fog);
      u.uFogDensity.value = look.fogDensity;
      // how much light the water body catches: sun plus sky, never fully black at night
      u.uLight.value = Math.min(1.2, look.sunIntensity * 0.35 + look.hemiIntensity * 0.25);
      u.uLamps.value = look.lamps;
    },
  };
}
