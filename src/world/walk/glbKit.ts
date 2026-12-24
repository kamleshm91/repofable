import { BufferAttribute, BufferGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshToonMaterial, Vector3 } from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { toonGradient } from "../materials";

/** Camera and courier positions for the cutaway, written each frame by the player. */
/** Foliage-only cutaway radius: a canopy right between the camera and the courier is not drawn (walls use `cutaway.radius`, kept at 0). */
export const foliageCut = { value: 5 };

export const cutaway = { cam: { value: new Vector3() }, player: { value: new Vector3() }, radius: { value: 5 } };

/** Night glow strength for windows and lamp lanterns (0 by day), written each frame from the hour. */
export const glow = { value: 0 };

/** Shared sway clock for trees and bushes (seconds); written by the layer that owns the frame loop. */
export const swayTime = { value: 0 };

/**
 * One toon material for the whole GLB kit. Per-instance wall, roof and accent colors come from instanced attributes, and the
 * `_SLOT` vertex attribute (0 fixed, 1 wall, 2 roof, 3 accent) says which one multiplies a vertex. `sway` adds a wind lean for foliage.
 */
/** Phase of the townspeople's stride in radians, written each frame by the herd. */
export const gaitPhase = { value: 0 };

/**
 * `walker`: true swings a townsperson's legs and arms; "quad" swings an animal's legs (the low fixed-colour parts) in a trot.
 * Each variant sets its own program cache key: every variant shares this one onBeforeCompile, and three.js keys compiled programs by its
 * source text, so without the key the first variant compiled was reused for all of them (townspeople then glided with stiff legs).
 */
export function createTintMaterial(sway = false, cut = false, walker: boolean | "quad" = false, facade: "near" | "far" | null = null, cutRadius = cutaway.radius): MeshToonMaterial {
  const m = new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() });
  const programKey = `tint:${sway ? 1 : 0}:${cut ? 1 : 0}:${walker === "quad" ? "q" : walker ? 1 : 0}:${facade ?? "-"}`;
  m.customProgramCacheKey = () => programKey;
  m.onBeforeCompile = (shader) => {
    if (sway) shader.uniforms.uTime = swayTime;
    if (walker) shader.uniforms.uGait = gaitPhase;
    shader.uniforms.uGlow = glow;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vGlow;\nuniform float uGlow;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * uGlow * vec3(0.62, 0.5, 0.26);");
    if (facade) {
      // Painted facade detail on wall-slot faces only (S3): near gets a stone plinth and plaster mottle, far gets a window grid so distant boxes read as houses.
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vObj;\nvarying vec3 vObjN;\nvarying float vWallSlot;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvObj = position;\nvObjN = normal;\nvWallSlot = aSlot;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vObj;\nvarying vec3 vObjN;\nvarying float vWallSlot;")
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
      if (vWallSlot > 0.5 && vWallSlot < 1.5 && abs(vObjN.y) < 0.35) {
        float across = abs(vObjN.x) > abs(vObjN.z) ? vObj.z : vObj.x;
        ${facade === "near"
          ? `float mott = sin(across * 3.1 + vObj.y * 1.7) * sin(across * 1.3 - vObj.y * 2.9);
        diffuseColor.rgb *= 1.0 + mott * 0.035;
        float plinth = 1.0 - smoothstep(0.35, 0.6, vObj.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.74, 0.8) * (0.6 + 0.4 * dot(diffuseColor.rgb, vec3(0.33))), plinth * 0.6);`
          : `vec2 cell = vec2(across / 1.5, vObj.y / 1.7);
        vec2 f = fract(cell) - 0.5;
        float row = floor(cell.y);
        float win = step(abs(f.x), 0.2) * step(abs(f.y), 0.26) * step(0.5, row) * step(row, 6.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.6, 0.78), win);
        diffuseColor.rgb *= 1.0 - 0.12 * step(0.3, abs(f.x)) * 0.0;`}
      }`,
        )
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n" + (facade === "far" ? "if (vWallSlot > 0.5 && vWallSlot < 1.5 && abs(vObjN.y) < 0.35) { float ac = abs(vObjN.x) > abs(vObjN.z) ? vObj.z : vObj.x; vec2 cf = vec2(ac / 1.5, vObj.y / 1.7); vec2 ff = fract(cf) - 0.5; float rw = floor(cf.y); totalEmissiveRadiance += step(abs(ff.x), 0.2) * step(abs(ff.y), 0.26) * step(0.5, rw) * step(rw, 6.5) * uGlow * vec3(0.7, 0.55, 0.25); }" : ""));
    }
    if (cut) {
      // Cutaway: whatever stands between the camera and the courier is not drawn, so a wall behind you never fills the screen.
      shader.uniforms.uCam = cutaway.cam;
      shader.uniforms.uPlayer = cutaway.player;
      shader.uniforms.uCutR = cutRadius;
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vCutPos;");
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvec4 cutP = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\ncutP = instanceMatrix * cutP;\n#endif\nvCutPos = (modelMatrix * cutP).xyz;",
      );
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vCutPos;\nuniform vec3 uCam;\nuniform vec3 uPlayer;\nuniform float uCutR;")
        .replace(
          "#include <clipping_planes_fragment>",
          "#include <clipping_planes_fragment>\n{ vec3 ab = uPlayer - uCam; float t = dot(vCutPos - uCam, ab) / dot(ab, ab); if (t > -0.2 && t < 0.97 && length(vCutPos - (uCam + ab * t)) < uCutR) discard; }",
        );
    }
    shader.vertexShader = (sway ? "uniform float uTime;\n" : "") + (walker ? "uniform float uGait;\n" : "") + (walker ? "attribute float aStill;\n" : "") + (walker === true ? "attribute float aSit;\n" : "") + (walker === "quad" ? "attribute float aRate;\n" : "") +
      shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vGlow;\nattribute float aSlot;\nattribute vec3 aWall;\nattribute vec3 aRoof;\nattribute vec3 aAccent;")
        .replace(
          "#include <color_vertex>",
          "#include <color_vertex>\n#ifdef USE_COLOR\n// Window glass (pale blue) and lamp lanterns (gold) are the fixed-color parts that light up at night.\nfloat glass = step(vColor.r * 1.6, vColor.b) * step(vColor.b, vColor.r * 2.8) * step(vColor.r * 1.3, vColor.g) * step(0.25, vColor.b);\nfloat gold = step(0.4, vColor.r) * step(vColor.b, vColor.r * 0.15) * step(vColor.r * 0.45, vColor.g);\nvGlow = aSlot < 0.5 ? max(glass, gold) : 0.0;\nvColor.rgb *= aSlot < 0.5 ? vec3(1.0) : 1.5 * (aSlot < 1.5 ? aWall : (aSlot < 2.5 ? aRoof : aAccent));\n#endif",
        )
        .replace(
          "#include <begin_vertex>",
          walker === "quad"
            ? `#include <begin_vertex>
      #ifdef USE_INSTANCING
        // Animal legs are the fixed-colour parts below y 0.2 (hooves, paws, chicken legs): they swing from the hip in a trot,
        // diagonal pairs together, so a sheep or dog walks instead of sliding along.
        // aRate: how fast this animal steps for its pace (D-117), so a cow ambles and a dog trots.
        float gq = uGait * 1.25 * aRate + instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23;
        float legQ = step(aSlot, 0.5) * step(position.y, 0.2);
        float sq = (position.x < 0.0 ? -1.0 : 1.0) * (position.z < -0.02 ? -1.0 : 1.0);
        // Standing still (an animal eating, D-106): no trot.
        float aq = legQ * sin(gq) * 0.5 * sq * (1.0 - aStill);
        float dq = 0.2 - position.y;
        transformed.z = position.z + dq * sin(aq);
        transformed.y = 0.2 - dq * cos(aq);
      #endif`
            : walker
            ? `#include <begin_vertex>
      #ifdef USE_INSTANCING
        // Townsperson (about 1.3 tall): legs swing from the hip at y 0.55, arms from the shoulder at y 0.98, in opposite time.
        float gp = uGait + instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23;
        float ax = abs(position.x);
        // Trousers and shoes only (not the bottom of the shirt, which reaches below the hip): the whole leg turns as one piece.
        float legM = step(position.y, 0.56) * step(0.001, ax) * step(ax, 0.16) * step(0.5, abs(aSlot - 1.0));
        float armM = step(0.6, position.y) * step(position.y, 1.02) * step(0.15, ax) * step(ax, 0.36);
        float sg = position.x < 0.0 ? -1.0 : 1.0;
        // aStill (per instance, 0 when the mesh has none) is 1 for someone standing still, waiting at a crossing: no steps.
        float ang = (legM * sin(gp) * 0.55 * sg - armM * sin(gp) * 0.45 * sg) * (1.0 - aStill);
        float hip = legM > 0.5 ? 0.55 : 0.98;
        float dy = position.y - hip;
        float cs = cos(ang);
        float sn = sin(ang);
        transformed.y = hip + dy * cs - position.z * sn;
        transformed.z = position.z * cs + dy * sn;
        // Sitting on a bench (D-117, D-119; aSit 1): thighs level forward from the hip, shins straight down from the knee (y 0.3) to the
        // ground. The chibi legs are too short to reach it from a bench seat, so the shin (trousers between the knee and the shoe top,
        // y 0.11 to 0.3) is drawn SHIN times longer and the shoe moved down with it: the feet rest flat on the ground, not dangling.
        // Arms come a little forward, hands towards the lap.
        if (aSit > 0.5 && legM > 0.5) {
          float knee = 0.3;
          float ankle = 0.11;
          float shin = 1.95;
          float fa = -1.5708;
          if (position.y >= knee) {
            float ty = position.y - 0.55;
            transformed.y = 0.55 + ty * cos(fa) - position.z * sin(fa);
            transformed.z = position.z * cos(fa) + ty * sin(fa);
          } else {
            float down = position.y >= ankle ? (knee - position.y) * shin : (knee - ankle) * shin + (ankle - position.y);
            transformed.y = 0.55 + (knee - 0.55) * cos(fa) - down;
            transformed.z = position.z + (knee - 0.55) * sin(fa);
          }
        }
        if (aSit > 0.5 && armM > 0.5) {
          float aa = -0.45;
          float ady = position.y - 0.98;
          transformed.y = 0.98 + ady * cos(aa) - position.z * sin(aa);
          transformed.z = position.z * cos(aa) + ady * sin(aa);
        }
        // Chibi proportions (S4): the courier has a big head, so townspeople's heads grow about the neck (y 1.06) to match. Heads do not swing, so this is exact.
        float headM = step(1.06, position.y);
        float headK = mix(1.0, 1.3, headM);
        transformed.x *= headK;
        transformed.z *= headK;
        transformed.y = mix(transformed.y, 1.06 + (transformed.y - 1.06) * headK, headM);
      #endif`
            : sway
            ? `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float phase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.29;
        float lean = position.y * position.y * 0.05;
        transformed.x += sin(uTime * 1.5 + phase) * lean;
        transformed.z += cos(uTime * 1.2 + phase) * lean * 0.6;
      #endif`
            : "#include <begin_vertex>",
        );
  };
  return m;
}

let loader: GLTFLoader | null = null;
const cache = new Map<string, Promise<BufferGeometry>>();
/** Geometries that have finished loading, for synchronous lookup. */
export const resolvedGeo = new Map<string, BufferGeometry>();

function getLoader(): GLTFLoader {
  if (!loader) loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath("/draco/"));
  return loader;
}

/** One geometry per GLB, shared by every instance. */
export function loadGeometry(url: string): Promise<BufferGeometry> {
  let p = cache.get(url);
  if (!p) {
    p = getLoader()
      .loadAsync(url)
      .then((gltf) => {
        let geo: BufferGeometry | null = null;
        gltf.scene.traverse((o) => {
          if (!geo && o instanceof Mesh) geo = o.geometry as BufferGeometry;
        });
        if (!geo) throw new Error(`no mesh in ${url}`);
        let g = geo as BufferGeometry;
        // Foliage was exported flat-shaded (faceted neon blobs): weld identical vertices and average the normals for soft, round canopies.
        if (/\/(tree|bush)-/.test(url)) {
          g = mergeVertices(g, 1e-3);
          g.computeVertexNormals();
        }
        // three lowercases custom glTF attributes; the shader reads it as aSlot.
        const slot = g.getAttribute("_slot") ?? g.getAttribute("_SLOT");
        g.setAttribute("aSlot", slot ? (slot as BufferAttribute) : new BufferAttribute(new Float32Array(g.getAttribute("position").count), 1));
        resolvedGeo.set(url, g);
        return g;
      });
    cache.set(url, p);
  }
  return p;
}

const tint = new Color();

/** An InstancedMesh with its own copy of `geo` carrying the three per-instance tint attributes. Dispose its geometry with the mesh. */
export function createBatch(geo: BufferGeometry, material: MeshToonMaterial, capacity: number): InstancedMesh {
  const g = geo.clone();
  for (const name of ["aWall", "aRoof", "aAccent"]) g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
  const mesh = new InstancedMesh(g, material, capacity);
  mesh.frustumCulled = false;
  return mesh;
}

/** Writes one instance's pose and tints. Call `commit` after the last one. */
export function writeInstance(mesh: InstancedMesh, i: number, matrix: Matrix4, wall: string, roof: string, accent: string) {
  mesh.setMatrixAt(i, matrix);
  const g = mesh.geometry;
  (g.getAttribute("aWall") as InstancedBufferAttribute).setXYZ(i, ...rgb(wall));
  (g.getAttribute("aRoof") as InstancedBufferAttribute).setXYZ(i, ...rgb(roof));
  (g.getAttribute("aAccent") as InstancedBufferAttribute).setXYZ(i, ...rgb(accent));
}

function rgb(hex: string): [number, number, number] {
  tint.set(hex);
  return [tint.r, tint.g, tint.b];
}

export function commit(mesh: InstancedMesh, count: number) {
  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;
  for (const name of ["aWall", "aRoof", "aAccent"]) (mesh.geometry.getAttribute(name) as InstancedBufferAttribute).needsUpdate = true;
}
