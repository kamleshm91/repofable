import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from "three";

/** Painted sky dome: horizon-to-zenith gradient, sun disk and glow, soft stylised clouds lit from the sun side, haze, and islands on the sea horizon. Linear HDR output. */
const VERT = /* glsl */ `varying vec3 vDir; void main(){ vDir = position; vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`;
const FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 uTop, uHorizon, uSunDir, uSunColor, uCloud;
uniform float uTime;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for(int i=0;i<5;i++){ s += a*vn(p); p = p*2.03 + 7.1; a *= 0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.5));
  col = mix(col, uHorizon * 0.85, smoothstep(0.0, -0.3, h));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 1500.0) * 14.0 + pow(sd, 48.0) * 0.5 + pow(sd, 6.0) * 0.2);
  // clouds on a projected plane, drifting slowly
  if (h > 0.0) {
    vec2 p = d.xz / (h + 0.18) * 1.5 + vec2(uTime * 0.004, 0.0);
    float c = fbm(p * 0.9);
    float cov = smoothstep(0.5, 0.74, c);
    float edge = smoothstep(0.5, 0.58, c) - smoothstep(0.62, 0.9, c);
    float lit = 0.55 + 0.6 * pow(sd, 2.0);
    vec3 cc = uCloud * lit;
    cc = mix(cc * 0.72, cc * 1.08 + uSunColor * 0.12 * pow(sd, 4.0), smoothstep(0.5, 0.85, c)); // darker flat bellies, bright lit tops
    cc += uSunColor * edge * 0.18 * pow(sd, 3.0);
    col = mix(col, cc, cov * smoothstep(0.0, 0.16, h) * 0.92);
  }
  // distant islands on the sea horizon (the sea is to the south, +z)
  float az = atan(d.x, d.z);
  float isl = (vn(vec2(az * 6.0, 3.0)) - 0.62) * 0.07 + (vn(vec2(az * 17.0, 9.0)) - 0.5) * 0.008;
  float mask = step(0.0, h) * step(h, max(isl, 0.0));
  col = mix(col, mix(uHorizon, vec3(0.1, 0.18, 0.3), 0.7), mask * 0.85);
  // haze band just above the horizon for depth
  col = mix(col, uHorizon, exp(-abs(h) * 14.0) * 0.45);
  gl_FragColor = vec4(col, 1.0);
}`;

export interface SkyDome {
  mesh: Mesh;
  set(look: { skyTop: string; skyHorizon: string; sunDir: [number, number, number]; sunColor: string; cloud: string }, time: number): void;
}

export function makeSky(): SkyDome {
  const mat = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: { uTop: { value: new Color() }, uHorizon: { value: new Color() }, uSunDir: { value: new Vector3(0, 1, 0) }, uSunColor: { value: new Color() }, uCloud: { value: new Color() }, uTime: { value: 0 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
  const mesh = new Mesh(new SphereGeometry(1, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return {
    mesh,
    set(look, time) {
      mat.uniforms.uTop.value.set(look.skyTop);
      mat.uniforms.uHorizon.value.set(look.skyHorizon);
      mat.uniforms.uSunDir.value.set(...look.sunDir);
      mat.uniforms.uSunColor.value.set(look.sunColor);
      mat.uniforms.uCloud.value.set(look.cloud);
      mat.uniforms.uTime.value = time;
    },
  };
}
