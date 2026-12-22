/* eslint-disable react-hooks/immutability, react-hooks/set-state-in-effect -- imperative three.js scene: lights, fog, materials and the renderer are external mutable objects driven per frame, which is what these rules cannot model */
"use client";

import { OrbitControls, PerspectiveCamera, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, GodRays, LUT, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { BlendFunction, LookupTexture, ToneMappingMode } from "postprocessing";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, FogExp2, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial, NoToneMapping, Object3D, PCFSoftShadowMap, PMREMGenerator, PointLight, Scene, SphereGeometry, Vector3,
  type PerspectiveCamera as Cam, type Texture,
} from "three";
import { CSM } from "three/examples/jsm/csm/CSM.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildTown, type Mesh as MeshData } from "@/lib/town/buildGeometry";
import { GOLDEN_HOUR, lookAtHour, mixColor, type Look } from "@/lib/town/colorScript";
import { buildTerrainField, type TerrainField } from "@/lib/town/heightfield";
import { planTown } from "@/lib/town/planTown";
import { flowerColor, propInstances, type Blob, type Panel } from "@/lib/town/propInstances";
import type { TownPlan } from "@/lib/town/types";
import { useWorldStore } from "@/store/world";
import type { RepoModel } from "@/types";
import { harborBoats } from "@/lib/town/harbor";
import { bobBoats, buildBoats, buildBreakwater, buildLighthouse, buildPier } from "./coast";
import { makeSea } from "./water";
import { foliageMaterial, glassMaterial, lampMaterial, picketMaterial, plainMaterial, roofMaterial, shared, terrainMaterial, trimMaterial, wallMaterial, type SurfaceTextures } from "./materials";
import { makeSky } from "./Sky";
import { picketMask, roofTileSet, stuccoSet } from "./textures";

const num = (s: string | null, d: number) => (s !== null && Number.isFinite(Number(s)) ? Number(s) : d);
const params = () => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);

/** Clock of the look-dev town: `?hour=` sets it, `window.__town.setHour(h)` changes it for scripted shots, photo mode overrides it. */
const clock = { hour: GOLDEN_HOUR, version: 0 };

function geometryOf(m: MeshData): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(m.pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(m.nor), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(m.uv), 2));
  g.setAttribute("color", new BufferAttribute(new Float32Array(m.col), 3));
  g.setAttribute("aH", new BufferAttribute(new Float32Array(m.h), 1));
  g.setAttribute("aGlow", new BufferAttribute(new Float32Array(m.glow), 1));
  g.setIndex(m.idx);
  g.computeBoundingSphere();
  return g;
}

function terrainGeometry(plan: TownPlan, field: TerrainField): BufferGeometry {
  const pad = 320;
  const { minX, minZ, maxX, maxZ } = plan.bounds;
  const step = 3;
  const x0 = minX - pad;
  const z0 = minZ - pad;
  const nx = Math.ceil((maxX + pad - x0) / step) + 1;
  const nz = Math.ceil((maxZ + 120 - z0) / step) + 1;
  const pos = new Float32Array(nx * nz * 3);
  const inside = (x: number, z: number) => x >= minX && x <= maxX && z >= minZ && z <= maxZ;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * step;
      const z = z0 + j * step;
      const o = (j * nx + i) * 3;
      pos[o] = x;
      pos[o + 1] = inside(x, z) ? field.heightAt(x, z) : plan.heightAt(x, z);
      pos[o + 2] = z;
    }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let k = 0;
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      idx.set([a, a + nx, a + 1, a + 1, a + nx, a + nx + 1], k);
      k += 6;
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setIndex(new BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return g;
}

const dummy = new Object3D();
function instanced(geo: BufferGeometry, mat: Mesh["material"], n: number, set: (i: number, o: Object3D) => void, color?: (i: number) => Color, shadows = true): InstancedMesh {
  const mesh = new InstancedMesh(geo, mat, Math.max(1, n));
  mesh.count = n;
  for (let i = 0; i < n; i++) {
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    set(i, dummy);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (color) mesh.setColorAt(i, color(i));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

const panelSet = (list: Panel[]) => (i: number, o: Object3D) => {
  const p = list[i];
  o.position.set(p.x, p.y + p.h / 2, p.z);
  o.rotation.y = p.rot;
  o.scale.set(p.len, p.h, p.t);
};
const blobSet = (list: Blob[]) => (i: number, o: Object3D) => {
  const p = list[i];
  o.position.set(p.x, p.y, p.z);
  o.rotation.y = p.rot;
  o.scale.set(p.sx, p.sy, p.sz);
};

/** Builds every mesh of the town once. Heavy, so it runs in useMemo; the materials are registered with CSM first. */
function buildWorld(repo: RepoModel, plan: TownPlan, field: TerrainField, csm: CSM, tex: { surfaces: SurfaceTextures; mask: Texture; ground: { grass: Texture; cobble: Texture; road: Texture; dirt: Texture; sand: Texture } }) {
  const root = new Object3D();
  const built = buildTown(plan, field.heightAt);
  const props = propInstances(plan, field.heightAt);
  const walls = new Mesh(geometryOf(built.walls), wallMaterial(csm, tex.surfaces));
  const roofs = new Mesh(geometryOf(built.roofs), roofMaterial(csm, tex.surfaces));
  const trim = new Mesh(geometryOf(built.trim), trimMaterial(csm, tex.surfaces));
  const glass = new Mesh(geometryOf(built.glass), glassMaterial(csm));
  for (const m of [walls, roofs, trim, glass]) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  glass.castShadow = false;
  const terrain = new Mesh(terrainGeometry(plan, field), terrainMaterial(csm, field, tex.ground));
  terrain.receiveShadow = true;
  root.add(terrain, walls, roofs, trim, glass);
  root.add(buildPier(plan), buildBreakwater(plan));
  const lighthouse = buildLighthouse(plan, field.heightAt(plan.coast.lighthouse.x, plan.coast.lighthouse.z));
  root.add(lighthouse.root);
  const boats = buildBoats(harborBoats(repo, plan));
  root.add(boats.root);
  const sea = makeSea(plan);
  root.add(sea.mesh);

  const foliage = foliageMaterial(csm);
  const sphere = new SphereGeometry(1, 14, 10);
  const green = (t: number) => new Color(mixColor("#4f7a2e", "#86a838", t));
  root.add(instanced(sphere, foliage, props.bushes.length, blobSet(props.bushes), (i) => green(props.bushes[i].tint)));
  root.add(instanced(sphere, foliage, props.hedge.length, blobSet(props.hedge), (i) => green(props.hedge[i].tint * 0.6)));
  root.add(instanced(sphere, plainMaterial(csm, "#ffffff", 0.6), props.flowers.length, blobSet(props.flowers), (i) => new Color(flowerColor(Math.floor(props.flowers[i].tint * 5)))));
  // trees: a trunk and three overlapping smooth crowns
  const crown = mergeGeometries([0, 1, 2].map((k) => { const s = new SphereGeometry(1, 14, 10); s.scale(1 - k * 0.12, 0.85, 1 - k * 0.12); s.translate((k - 1) * 0.55, 3.2 + k * 0.45, (k % 2 ? 0.4 : -0.3)); return s; }))!;
  const trunk = new CylinderGeometry(0.16, 0.26, 3.4, 8);
  trunk.translate(0, 1.7, 0);
  root.add(instanced(crown, foliage, props.trees.length, (i, o) => { const t = props.trees[i]; o.position.set(t.x, t.y, t.z); o.scale.setScalar(t.s * 1.05); o.rotation.y = i; }, (i) => new Color(mixColor("#5d8a30", "#9bb43c", props.trees[i].tint))));
  root.add(instanced(trunk, plainMaterial(csm, "#6a4a30", 0.95), props.trees.length, (i, o) => { const t = props.trees[i]; o.position.set(t.x, t.y, t.z); o.scale.setScalar(t.s); }));
  // fences, walls, soil, wood
  const unit = new BoxGeometry(1, 1, 1);
  unit.translate(0, 0, 0);
  root.add(instanced(unit, picketMaterial(csm, tex.mask), props.picket.length, panelSet(props.picket)));
  root.add(instanced(unit, plainMaterial(csm, "#d8c8a8", 0.95, tex.surfaces.stucco.map), props.stone.length, panelSet(props.stone)));
  root.add(instanced(unit, plainMaterial(csm, "#5a3d28", 1), props.soil.length, (i, o) => { const p = props.soil[i]; o.position.set(p.x, p.y + p.h / 2, p.z); o.rotation.y = p.rot; o.scale.set(p.len, p.h, p.t); }));
  root.add(instanced(unit, plainMaterial(csm, "#8a6038", 0.95), props.woodpiles.length, panelSet(props.woodpiles)));
  root.add(instanced(new BoxGeometry(0.14, 1, 0.14), plainMaterial(csm, "#e8dcc4", 0.85), props.posts.length, (i, o) => { const p = props.posts[i]; o.position.set(p.x, p.y + p.h / 2, p.z); o.scale.y = p.h; }));
  // lamps
  const lm = lampMaterial();
  root.add(instanced(new CylinderGeometry(0.06, 0.09, 3.6, 8), plainMaterial(csm, "#2e2a26", 0.5), props.lamps.length, (i, o) => { const l = props.lamps[i]; o.position.set(l.x, l.y + 1.8, l.z); }));
  const bulbs = instanced(new SphereGeometry(0.26, 12, 8), lm, props.lamps.length, (i, o) => { const l = props.lamps[i]; o.position.set(l.x, l.y + 3.7, l.z); }, undefined, false);
  root.add(bulbs);
  return { root, sea, lighthouse, boats, lamps: props.lamps, lampMat: lm, stats: { boats: boats.boats.length, windows: built.windows, chimneys: built.chimneys.length, trees: props.trees.length, bushes: props.bushes.length, panels: props.picket.length + props.stone.length + props.hedge.length } };
}

/** Writes the colour script into the lights, sky, fog and environment. Only does work when the hour changed. */
function LookDriver({ csm, hemi, lampLights, lamps, lampMat, skyRef, world }: { world: { sea: ReturnType<typeof makeSea>; lighthouse: ReturnType<typeof buildLighthouse>; boats: ReturnType<typeof buildBoats> }; csm: CSM; hemi: HemisphereLight; lampLights: PointLight[]; lamps: Array<{ x: number; y: number; z: number }>; lampMat: MeshBasicMaterial; skyRef: ReturnType<typeof makeSky> }) {
  const { gl, scene, camera } = useThree();
  const pmrem = useMemo(() => new PMREMGenerator(gl), [gl]);
  const envScene = useMemo(() => { const s = new Scene(); const sky = makeSky(); sky.mesh.scale.setScalar(50); s.add(sky.mesh); return { s, sky }; }, []);
  const envTarget = useRef<ReturnType<PMREMGenerator["fromScene"]> | null>(null);
  const seen = useRef({ v: -1, hour: -1, mat: null as MeshBasicMaterial | null });
  const nearest = useRef(0);
  useFrame((state) => {
    const st = useWorldStore.getState();
    const hour = st.photo.on && st.photo.hour !== null ? st.photo.hour : clock.hour;
    const look = lookAtHour(hour);
    if (seen.current.hour !== hour || seen.current.mat !== lampMat) {
      seen.current.hour = hour;
      seen.current.mat = lampMat; // a rebuilt world brings a fresh lamp material that must get the current look too
      const sd = new Vector3(...look.sunDir);
      csm.lightDirection.copy(sd).multiplyScalar(-1).normalize();
      for (const l of csm.lights) {
        l.color.set(look.sunColor);
        l.intensity = look.sunIntensity;
      }
      hemi.color.set(look.hemiSky);
      hemi.groundColor.set(look.hemiGround);
      hemi.intensity = look.hemiIntensity;
      scene.fog = new FogExp2(new Color(look.fog), look.fogDensity);
      scene.environmentIntensity = look.envIntensity;
      shared.uWindows.value = look.windows;
      shared.uLamp.value = look.lamps;
      shared.uWarm.value.set(mixColor("#ffc878", "#ffb060", look.lamps));
      lampMat.color.set("#3a3028").lerp(new Color("#ffc060").multiplyScalar(4), Math.min(1, look.lamps * 1.4));
      envScene.sky.set(look, 0);
      envTarget.current?.dispose();
      envTarget.current = pmrem.fromScene(envScene.s, 0, 0.1, 100);
      scene.environment = envTarget.current.texture;
      const w = window as unknown as { __look?: Look };
      w.__look = look;
    }
    skyRef.set(look, state.clock.elapsedTime);
    world.sea.set(look, camera.position, state.clock.elapsedTime);
    world.lighthouse.set(look.lamps, state.clock.elapsedTime);
    bobBoats(world.boats, state.clock.elapsedTime);
    skyRef.mesh.position.copy(camera.position);
    skyRef.mesh.scale.setScalar((camera as Cam).far * 0.9);
    const sv = new Vector3(...look.sunDir).transformDirection(camera.matrixWorldInverse);
    shared.uSunV.value = [sv.x, sv.y, sv.z];
    csm.update();
    // the four lamps nearest the camera cast real light (only when lamps are on)
    nearest.current -= state.clock.getDelta();
    if (look.lamps > 0.05 && lamps.length) {
      const ranked = lamps.map((l) => ({ l, d: (l.x - camera.position.x) ** 2 + (l.z - camera.position.z) ** 2 })).sort((a, b) => a.d - b.d).slice(0, lampLights.length);
      lampLights.forEach((pl, i) => {
        const r = ranked[i];
        if (!r) return;
        pl.position.set(r.l.x, r.l.y + 3.5, r.l.z);
        pl.intensity = look.lamps * 90;
      });
    } else lampLights.forEach((pl) => (pl.intensity = 0));
  });
  return null;
}

function makeLut(look: Look, lut: LookupTexture) {
  const size = lut.image.width;
  const d = lut.image.data as unknown as Float32Array | Uint8Array;
  const f32 = d instanceof Float32Array;
  const sh = new Color(look.grade.shadow);
  const hi = new Color(look.grade.highlight);
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++) {
        const o = ((b * size + g) * size + r) * 4;
        let rgb = [r / (size - 1), g / (size - 1), b / (size - 1)];
        const l = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
        rgb = rgb.map((c) => l + (c - l) * look.grade.saturation);
        rgb = rgb.map((c) => (c - 0.5) * look.grade.contrast + 0.5);
        const t = Math.min(1, Math.max(0, (l - 0.05) / 0.8));
        const tint = [0, 1, 2].map((k) => (1 - look.grade.shadowAmount * (1 - t)) + look.grade.shadowAmount * (1 - t) * [sh.r, sh.g, sh.b][k] * 1.6 + 0);
        const tintH = [0, 1, 2].map((k) => (1 - look.grade.highlightAmount * t) + look.grade.highlightAmount * t * [hi.r, hi.g, hi.b][k] * 1.15);
        rgb = rgb.map((c, k) => Math.min(1, Math.max(0, c * tint[k] * tintH[k])));
        for (let k = 0; k < 3; k++) d[o + k] = f32 ? rgb[k] : Math.round(rgb[k] * 255);
        d[o + 3] = f32 ? 1 : 255;
      }
  lut.needsUpdate = true;
}

function Post({ look, tier, sun }: { look: Look; tier: string; sun: Mesh | null }) {
  const lut = useMemo(() => LookupTexture.createNeutral(32), []);
  useMemo(() => makeLut(look, lut), [look, lut]);
  const high = tier === "high";
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {high ? <N8AO aoRadius={3.5} distanceFalloff={1.2} intensity={2.4} quality="medium" halfRes color="#3a2a40" /> : <></>}
      {high && sun ? <GodRays sun={sun} samples={40} density={0.9} decay={0.92} weight={0.3} exposure={0.45} clampMax={0.9} blur /> : <></>}
      <Bloom luminanceThreshold={1.0} luminanceSmoothing={0.25} intensity={look.bloom} mipmapBlur />
      <ToneMapping mode={ToneMappingMode.AGX} />
      <LUT lut={lut} blendFunction={BlendFunction.NORMAL} />
      <Vignette offset={0.3} darkness={0.45} />
      {tier !== "low" ? <SMAA /> : <></>}
    </EffectComposer>
  );
}

function World({ repo, plan, tier }: { repo: RepoModel; plan: TownPlan; tier: string }) {
  const { scene, camera, gl } = useThree();
  const field = useMemo(() => buildTerrainField(plan), [plan]);
  const stucco = useMemo(() => stuccoSet(), []);
  const tiles = useMemo(() => roofTileSet(), []);
  const mask = useMemo(() => picketMask(), []);
  const [grass, cobble, road, dirt, sand] = useTexture(["/textures/grass_diff.jpg", "/textures/cobble_main_diff.jpg", "/textures/gravel_lane_diff.jpg", "/textures/mud_diff.jpg", "/textures/riverbed_diff.jpg"]);
  useMemo(() => [grass, cobble, road, dirt, sand].forEach((t) => { t.wrapS = t.wrapT = 1000; t.colorSpace = "srgb"; t.anisotropy = 8; t.needsUpdate = true; }), [grass, cobble, road, dirt, sand]);
  // CSM adds lights to the scene when it is constructed, so it is created in an effect (never in useMemo: strict mode runs memos twice and the extra lights would break every shader)
  const [csm, setCsm] = useState<CSM | null>(null);
  useEffect(() => {
    const c = new CSM({ maxFar: 520, cascades: 3, mode: "practical", parent: scene, shadowMapSize: tier === "low" ? 1024 : 2048, lightDirection: new Vector3(-0.4, -0.5, -0.4).normalize(), camera: camera as Cam, lightIntensity: 3, lightMargin: 220 });
    c.fade = true;
    for (const l of c.lights) {
      l.shadow.bias = -0.0004;
      l.shadow.normalBias = 0.25;
      l.shadow.radius = 3;
    }
    setCsm(c);
    return () => {
      c.dispose();
      c.remove();
      for (const l of c.lights) { scene.remove(l); scene.remove(l.target); }
      setCsm(null);
    };
  }, [scene, camera, tier]);
  const world = useMemo(() => (csm ? buildWorld(repo, plan, field, csm, { surfaces: { stucco, tiles }, mask, ground: { grass, cobble, road, dirt, sand } }) : null), [repo, plan, field, csm, stucco, tiles, mask, grass, cobble, road, dirt, sand]);
  const hemi = useMemo(() => new HemisphereLight("#fff", "#888", 1), []);
  const lampLights = useMemo(() => [0, 1, 2, 3].map(() => { const l = new PointLight("#ffbb66", 0, 26, 1.6); return l; }), []);
  const sky = useMemo(() => makeSky(), []);
  const sunMesh = useMemo(() => { const m = new Mesh(new SphereGeometry(1, 8, 8), new MeshBasicMaterial({ color: "#ffd9a0", transparent: true, opacity: 0, depthWrite: false })); return m; }, []);
  const [look, setLook] = useState(() => lookAtHour(GOLDEN_HOUR));
  const lastHour = useRef(-1);
  useFrame(({ camera: cam }) => {
    const st = useWorldStore.getState();
    const hour = st.photo.on && st.photo.hour !== null ? st.photo.hour : clock.hour;
    if (hour !== lastHour.current) {
      lastHour.current = hour;
      setLook(lookAtHour(hour));
    }
    const l = lookAtHour(hour);
    sunMesh.position.copy(cam.position).addScaledVector(new Vector3(...l.sunDir), 900);
    sunMesh.scale.setScalar(60);
    sunMesh.updateMatrixWorld();
  });
  useEffect(() => {
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = PCFSoftShadowMap;
    gl.toneMapping = NoToneMapping; // tone mapping (AgX) is done by the post chain
  }, [gl]);
  useEffect(() => {
    if (!world) return;
    const w = window as unknown as { __town?: unknown };
    w.__town = { plan, field, stats: world.stats, boatNames: world.boats.boats.map((b) => b.boat.name), lampMat: world.lampMat, setHour: (h: number) => { clock.hour = h; clock.version++; }, renderer: gl };
  }, [plan, field, world, gl]);
  if (!csm || !world) return null;
  return (
    <>
      <primitive object={world.root} />
      <primitive object={hemi} />
      <primitive object={sky.mesh} />
      <primitive object={sunMesh} />
      {lampLights.map((l, i) => <primitive key={i} object={l} />)}
      <LookDriver world={world} csm={csm} hemi={hemi} lampLights={lampLights} lamps={world.lamps} lampMat={world.lampMat} skyRef={sky} />
      <Post look={look} tier={tier} sun={sunMesh} />
    </>
  );
}

function Camera({ plan }: { plan: TownPlan }) {
  const p = useMemo(() => params(), []);
  const cam = p.get("cam")?.split(",").map(Number);
  const pz = plan.coast.promenadeZ;
  const [x, y, z, tx, ty, tz] = cam && cam.length === 6 && cam.every(Number.isFinite) ? cam : [-60, 120, pz + 170, 0, 6, pz * 0.55];
  return (
    <>
      <PerspectiveCamera makeDefault fov={50} near={0.3} far={5000} position={[x, y, z]} />
      <OrbitControls target={[tx, ty, tz]} maxPolarAngle={Math.PI * 0.495} minDistance={2} maxDistance={1800} />
    </>
  );
}

export default function TownScene({ repo }: { repo: RepoModel }) {
  const plan = useMemo(() => planTown(repo), [repo]);
  const p = useMemo(() => (typeof window === "undefined" ? new URLSearchParams() : params()), []);
  const tier = p.get("quality") ?? "high";
  useEffect(() => {
    clock.hour = num(p.get("hour"), GOLDEN_HOUR);
  }, [p]);
  return (
    <Canvas shadows dpr={[1, tier === "high" ? 1.5 : 1]} gl={{ antialias: false, toneMapping: NoToneMapping, powerPreference: "high-performance" }}>
      <Suspense fallback={null}>
        <Camera plan={plan} />
        <World repo={repo} plan={plan} tier={tier} />
      </Suspense>
    </Canvas>
  );
}

