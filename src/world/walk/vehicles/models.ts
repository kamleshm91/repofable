import { Group, Mesh, MeshToonMaterial, type BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { VehicleKind } from "@/lib/vehicles";
import { LOOKDEV } from "../../lookdev";
import { toonGradient } from "../../materials";
import { PLAYER_SCALE } from "../state";
import { Mesher } from "./builder";

/*
 * Chunky, rounded, hand-painted vehicles built from primitives, in "courier units" (the courier model is 1.3 tall) and scaled by
 * PLAYER_SCALE when placed. All face +z. Each moving part is its own named Group so the rig can turn wheels, swing legs and steer.
 * Colors come from LOOKDEV.vehicles. Draw calls per vehicle: 4 to 9.
 */
const V = LOOKDEV.vehicles;
export const COLORWAYS = V.bodies.length;

/** The courier's own look (teal beanie, yellow jacket, brown hair), shared with the rider of the delivery tricycle. */
export const COURIER_LOOK = { shirt: "#E8B53A", hat: "#1FB5A8", hair: "#6B3A1E" };

export interface Rig {
  root: Group;
  body: Group;
  /** Wheel pairs and their radius (world units), turned by distance travelled. */
  axles: Array<{ g: Group; r: number }>;
  steer: Group | null;
  legsA: Group[];
  legsB: Group[];
  /** Rider's legs, driven like pedals. */
  pedals: Group[];
  /** Sockets: where a driver sits and where hands go (used by the parcel basket and the player). */
  sockets: { seat: Group; hands: Group; basket: Group | null };
  kind: VehicleKind;
  parked: boolean;
}

let material: MeshToonMaterial | null = null;
export function vehicleMaterial(): MeshToonMaterial {
  material ??= new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() });
  return material;
}
export function disposeVehicleAssets() {
  material?.dispose();
  material = null;
  cache.forEach((g) => g.dispose());
  cache.clear();
}

const cache = new Map<string, BufferGeometry>();
/** Geometry is built once per key and shared by every instance of a model. */
export function geo(key: string, make: (m: Mesher) => void): BufferGeometry {
  let g = cache.get(key);
  if (!g) {
    const m = new Mesher();
    make(m);
    g = m.build();
    cache.set(key, g);
  }
  return g;
}

export function mesh(g: BufferGeometry): Mesh {
  const m = new Mesh(g, vehicleMaterial());
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
export function group(name: string, x = 0, y = 0, z = 0): Group {
  const g = new Group();
  g.name = name;
  g.position.set(x, y, z);
  return g;
}

/** A pair of spoked wheels on an axle; the group's origin is the axle centre. */
export function wheelPair(name: string, key: string, r: number, track: number, x = 0, y = r, z = 0, w = 0.07): Group {
  const g = group(name, x, y, z);
  g.add(
    mesh(
      geo(`wheel:${key}`, (m) => {
        for (const side of [-1, 1]) {
          m.ring(r - 0.03, 0.035, V.wheel, [side * track, 0, 0]);
          m.cyl(0.07, 0.07, w + 0.03, V.metal, [side * track, 0, 0], [0, 0, Math.PI / 2]);
          for (let k = 0; k < 3; k++) m.box(w, r * 1.86, 0.05, V.wheel, [side * track, 0, 0], [(k * Math.PI) / 3, 0, 0], 0.02);
        }
        m.cyl(0.03, 0.03, track * 2, V.darkWood, [0, 0, 0], [0, 0, Math.PI / 2], 6);
      }),
    ),
  );
  return g;
}

/** A chibi person (big head, chunky body, beanie) like the courier. `pose` shapes the arms and legs; legs are separate groups so they can swing. */
export interface PersonLook {
  shirt: string;
  hat: string;
  hair: string;
}

/** What the driver of a vehicle of colorway `cw` wears: the same person walks off in it when they leave the vehicle (D-105). */
export function driverLook(cw: number): PersonLook & { trousers: string } {
  return { shirt: V.clothes[(cw * 3 + 1) % V.clothes.length], hat: V.hats[cw % V.hats.length], hair: V.hair[(cw + 2) % V.hair.length], trousers: TROUSERS };
}
const TROUSERS = "#3a4a7a";

export function person(name: string, cw: number, pose: "sit" | "ride" | "stand" | "push", look?: PersonLook): { g: Group; legs: Group[] } {
  const own = driverLook(cw);
  const clothes = look?.shirt ?? own.shirt;
  const hat = look?.hat ?? own.hat;
  const hair = look?.hair ?? own.hair;
  const g = group(name);
  const sitting = pose === "sit";
  const hipY = sitting ? 0 : 0.44;
  g.add(
    mesh(
      geo(`person:${pose}:${clothes}:${hat}:${hair}`, (m) => {
        const ty = hipY + 0.2; // torso centre
        m.box(0.34, 0.36, 0.26, clothes, [0, ty, 0], [0, 0, 0], 0.1);
        m.ball(0.27, V.skin, [0, ty + 0.5, 0.02], [1, 0.95, 0.95]);
        // hair fringe and beanie
        m.ball(0.285, hair, [0, ty + 0.55, -0.04], [1, 0.8, 0.95]);
        m.ball(0.29, hat, [0, ty + 0.66, 0.0], [1, 0.62, 1]);
        m.ball(0.055, V.bodies[2], [0, ty + 0.84, 0.0]);
        // eyes
        m.ball(0.032, V.eye, [-0.095, ty + 0.5, 0.25]);
        m.ball(0.032, V.eye, [0.095, ty + 0.5, 0.25]);
        // arms: forward and a little down to the handlebar, reins or handles
        const reach = pose === "stand" ? 0.15 : 0.5;
        for (const s of [-1, 1]) m.box(0.1, 0.1, reach, clothes, [s * 0.23, ty + 0.05, 0.1 + reach / 2], [pose === "stand" ? 0 : 0.35, 0, 0], 0.04);
        if (sitting) for (const s of [-1, 1]) m.box(0.12, 0.12, 0.38, "#3a4a7a", [s * 0.09, ty - 0.22, 0.2], [0, 0, 0], 0.05);
      }),
    ),
  );
  const legs: Group[] = [];
  if (!sitting) {
    for (const s of [-1, 1]) {
      const leg = group(`${name}:leg${s}`, s * 0.09, hipY, 0);
      leg.add(mesh(geo("person:leg", (m) => m.box(0.12, 0.4, 0.14, "#3a4a7a", [0, -0.2, 0], [0, 0, 0], 0.05))));
      leg.add(mesh(geo("person:shoe", (m) => m.box(0.13, 0.08, 0.2, V.darkWood, [0, -0.42, 0.04], [0, 0, 0], 0.03))));
      g.add(leg);
      legs.push(leg);
    }
  }
  return { g, legs };
}

/** A hex colour darkened (k < 1) or lightened towards white (k > 1). */
function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(k <= 1 ? v * k : v + (255 - v) * Math.min(1, k - 1));
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

/**
 * Donkey (small) or horse (tall): body and head static, two diagonal leg pairs swing (D-114). A rounded barrel with chest and rump, an
 * arched neck under a mane of tufts, a long head with a pale muzzle, nostrils, eyes with whites, a forelock, and ears (a donkey's long,
 * dark-tipped); a collar and harness; a tail (a horse's flowing, a donkey's with a tuft). Legs taper to a fetlock and a dark hoof.
 */
function animal(name: string, big: boolean, coat: string, mane: string): { g: Group; legsA: Group; legsB: Group } {
  const s = big ? 1.25 : 1;
  const g = group(name);
  const legH = 0.5 * s;
  const dark = shade(coat, 0.7);
  const pale = big ? "#F2E4CC" : shade(coat, 1.55);
  const leather = "#5A3A24";
  g.add(
    mesh(
      geo(`animal:${big}:${coat}:${mane}`, (m) => {
        const y0 = legH + 0.2 * s;
        // Barrel, chest and rump: three overlapping rounded masses instead of one box.
        m.ball(0.24 * s, coat, [0, y0, 0], [0.92, 0.9, 1.9]);
        m.ball(0.21 * s, coat, [0, y0 + 0.02 * s, 0.3 * s], [1, 1.05, 1]);
        m.ball(0.22 * s, coat, [0, y0 + 0.04 * s, -0.32 * s], [1, 1, 1]);
        // A paler belly (a donkey's is nearly white), and a donkey's dark cross along the back and over the shoulders.
        m.ball(0.2 * s, pale, [0, y0 - 0.09 * s, 0], [0.85, 0.5, 1.7]);
        if (!big) {
          m.box(0.05 * s, 0.03 * s, 0.86 * s, dark, [0, y0 + 0.215 * s, 0], [0, 0, 0], 0.012);
          m.box(0.44 * s, 0.03 * s, 0.05 * s, dark, [0, y0 + 0.18 * s, 0.28 * s], [0, 0, 0], 0.012);
        }
        // The neck, arched up and forward, and the head on it, tipped down.
        m.cyl(0.11 * s, 0.15 * s, 0.5 * s, coat, [0, legH + 0.52 * s, 0.46 * s], [0.62, 0, 0], 10);
        m.ball(0.12 * s, coat, [0, legH + 0.76 * s, 0.6 * s], [0.95, 1, 1.1]);
        m.box(0.2 * s, 0.22 * s, 0.38 * s, coat, [0, legH + 0.76 * s, 0.76 * s], [0.35, 0, 0], 0.09);
        m.ball(0.11 * s, pale, [0, legH + 0.66 * s, 0.92 * s], [0.95, 0.85, 0.95]);
        for (const x of [-0.045, 0.045]) m.ball(0.022 * s, "#3A2A22", [x * s, legH + 0.66 * s, 1.02 * s]);
        // A white blaze down a horse's face.
        if (big) m.box(0.05 * s, 0.02 * s, 0.28 * s, "#F8F2E8", [0, legH + 0.84 * s, 0.78 * s], [0.35, 0, 0], 0.01);
        // Eyes: a white, a dark pupil, set on the sides of the head.
        for (const x of [-1, 1]) {
          m.ball(0.04 * s, "#FFFFFF", [x * 0.1 * s, legH + 0.84 * s, 0.7 * s], [0.6, 1, 1]);
          m.ball(0.028 * s, V.eye, [x * 0.118 * s, legH + 0.845 * s, 0.715 * s], [0.6, 1, 1]);
        }
        // Ears: a horse's short and pricked, a donkey's long and dark-tipped.
        const earH = (big ? 0.16 : 0.3) * s;
        for (const x of [-1, 1]) {
          m.cyl(0.0, 0.045 * s, earH, coat, [x * 0.07 * s, legH + 0.92 * s + earH / 2, 0.6 * s], [-0.25, 0, x * 0.3], 6);
          m.ball(0.022 * s, shade(coat, 1.35), [x * 0.07 * s, legH + 0.92 * s + earH * 0.3, 0.615 * s], [0.6, 2.2, 0.4]);
          if (!big) m.cyl(0.0, 0.03 * s, 0.09 * s, "#2B1B14", [x * (0.07 + earH * 0.3) * s, legH + 0.92 * s + earH * 0.93, 0.6 * s - earH * 0.2], [-0.25, 0, x * 0.3], 6);
        }
        // Mane: tufts down the crest of the neck, and a forelock between the ears.
        for (let k = 0; k < 6; k++) {
          const f = k / 5;
          m.box(0.07 * s, (big ? 0.15 : 0.1) * s, 0.09 * s, mane, [0, legH + (0.9 - f * 0.42) * s, (0.58 - f * 0.3) * s], [0.6, 0, (k % 2 ? 0.12 : -0.12)], 0.025);
        }
        m.box(0.09 * s, 0.1 * s, 0.05 * s, mane, [0, legH + 0.9 * s, 0.7 * s], [0.6, 0, 0], 0.02);
        // Tail: a horse's long and flowing, a donkey's a thin rope with a dark tuft.
        if (big) {
          m.box(0.09 * s, 0.22 * s, 0.09 * s, mane, [0, legH + 0.3 * s, -0.55 * s], [-0.6, 0, 0], 0.03);
          m.box(0.1 * s, 0.32 * s, 0.08 * s, mane, [0, legH + 0.05 * s, -0.62 * s], [-0.15, 0, 0], 0.035);
        } else {
          m.cyl(0.015 * s, 0.02 * s, 0.4 * s, coat, [0, legH + 0.16 * s, -0.56 * s], [-0.25, 0, 0], 6);
          m.ball(0.05 * s, mane, [0, legH - 0.04 * s, -0.6 * s], [0.8, 1.6, 0.8]);
        }
        // Harness: a padded collar round the base of the neck with brass hames, a girth strap, a saddle pad, and a bridle.
        m.ring(0.15 * s, 0.045 * s, leather, [0, legH + 0.46 * s, 0.4 * s], [0.95, 0, 0]);
        for (const x of [-1, 1]) m.ball(0.03 * s, "#C9A048", [x * 0.17 * s, legH + 0.56 * s, 0.38 * s]);
        m.box(0.48 * s, 0.05 * s, 0.07 * s, leather, [0, y0 + 0.02 * s, 0.08 * s], [0, 0, 0], 0.015);
        m.box(0.36 * s, 0.04 * s, 0.26 * s, V.bodies[(big ? 0 : 3) % V.bodies.length], [0, y0 + 0.215 * s, 0.05 * s], [0, 0, 0], 0.015);
        m.box(0.22 * s, 0.03 * s, 0.03 * s, leather, [0, legH + 0.76 * s, 0.86 * s], [0.35, 0, 0], 0.008);
        m.box(0.21 * s, 0.03 * s, 0.03 * s, leather, [0, legH + 0.9 * s, 0.66 * s], [0.35, 0, 0], 0.008);
        if (big) for (const x of [-1, 1]) m.box(0.02 * s, 0.07 * s, 0.08 * s, leather, [x * 0.12 * s, legH + 0.86 * s, 0.7 * s], [0, 0, 0], 0.006);
      }),
    ),
  );
  const mk = (n: string, pairs: Array<[number, number]>) => {
    const grp = group(n);
    for (const [x, z] of pairs) {
      const leg = group(`${n}:${x}:${z}`, x * s, legH, z * s);
      leg.add(mesh(geo(`animal:leg:${big}:${coat}`, (m) => {
        // Thigh, knee, cannon, fetlock (a horse's feathered pale) and hoof.
        m.cyl(0.05 * s, 0.075 * s, legH * 0.45, coat, [0, -legH * 0.2, 0], [0, 0, 0], 8);
        m.ball(0.055 * s, coat, [0, -legH * 0.48, 0.005]);
        m.cyl(0.04 * s, 0.05 * s, legH * 0.42, coat, [0, -legH * 0.7, 0], [0, 0, 0], 8);
        m.cyl(0.06 * s, 0.05 * s, 0.07 * s, big ? "#F2E4CC" : shade(coat, 0.8), [0, -legH + 0.1 * s, 0], [0, 0, 0], 8);
        m.cyl(0.055 * s, 0.065 * s, 0.07 * s, V.darkWood, [0, -legH + 0.035, 0.008], [0, 0, 0], 8);
      })));
      grp.add(leg);
    }
    return grp;
  };
  const legsA = mk("legsA", [[-0.14, 0.32], [0.14, -0.32]]);
  const legsB = mk("legsB", [[0.14, 0.32], [-0.14, -0.32]]);
  g.add(legsA, legsB);
  return { g, legsA, legsB };
}

export const newRig = (kind: VehicleKind, parked: boolean): Rig => {
  const root = group("root");
  const body = group("body");
  root.add(body);
  return { root, body, axles: [], steer: null, legsA: [], legsB: [], pedals: [], sockets: { seat: group("seat"), hands: group("hands"), basket: null }, kind, parked };
};

/** A cart or wagon bed with side boards, a bench and a colored cloth roof option. */
function bed(m: Mesher, w: number, d: number, y: number, body: string, trim: string, sides = true) {
  m.box(w, 0.12, d, V.wood, [0, y, 0], [0, 0, 0], 0.04);
  if (sides) {
    for (const s of [-1, 1]) m.box(0.07, 0.3, d, body, [s * (w / 2 - 0.035), y + 0.2, 0], [0, 0, 0], 0.03);
    m.box(w, 0.3, 0.07, body, [0, y + 0.2, -d / 2 + 0.035], [0, 0, 0], 0.03);
    m.box(w + 0.02, 0.05, d + 0.02, trim, [0, y + 0.36, 0], [0, 0, 0], 0.02);
  }
}

/** A vehicle of a kind and colorway: with its driver unless `parked`, dressed as `look` when given (the courier, when they ride it). */
export function buildRig(kind: VehicleKind, colorway: number, parked: boolean, look?: PersonLook): Rig {
  const cw = colorway % COLORWAYS;
  const body = V.bodies[cw];
  const trim = V.trims[cw];
  const rig = newRig(kind, parked);
  const { body: b } = rig;
  const addAxle = (g: Group, r: number) => {
    b.add(g);
    rig.axles.push({ g, r: r * PLAYER_SCALE });
  };
  switch (kind) {
    case "donkey-cart":
    case "horse-wagon": {
      const big = kind === "horse-wagon";
      const L = big ? 1.1 : 0.9;
      b.add(mesh(geo(`${kind}:${cw}`, (m) => {
        bed(m, big ? 1.05 : 0.9, L * 1.25, 0.62, body, trim);
        // driver's bench
        m.box(0.7, 0.1, 0.28, V.darkWood, [0, 0.98, L * 0.42], [0, 0, 0], 0.03);
        m.box(0.7, 0.3, 0.07, body, [0, 1.12, L * 0.26], [0, 0, 0], 0.03);
        // shafts to the animal
        for (const s of [-1, 1]) m.cyl(0.025, 0.025, 1.35, V.darkWood, [s * 0.32, 0.62, L * 1.0], [Math.PI / 2, 0, 0], 6);
        if (big) {
          // cloth canopy on hoops
          for (const z of [-0.55, -0.25, 0.05]) m.ring(0.5, 0.025, V.darkWood, [0, 0.86, z * L], [0, 0, 0]);
          m.box(1.0, 0.04, L * 0.9, V.canopy[0], [0, 1.39, -0.25 * L], [0, 0, 0], 0.02);
          m.box(1.02, 0.045, 0.2, trim, [0, 1.395, -0.55 * L], [0, 0, 0], 0.02);
        }
      })));
      addAxle(wheelPair("axle0", `cart:${big}`, big ? 0.44 : 0.4, big ? 0.58 : 0.52, 0, big ? 0.44 : 0.4, -0.15), big ? 0.44 : 0.4);
      const a = animal("animal", big, big ? V.horses[cw % V.horses.length] : V.donkey, big ? "#2B1B14" : "#5E5054");
      a.g.position.set(0, 0, L * 1.0 + 0.9);
      b.add(a.g);
      rig.legsA.push(a.legsA);
      rig.legsB.push(a.legsB);
      if (!parked) {
        const p = person("driver", cw, "sit", look);
        p.g.position.set(0, 1.04, L * 0.42);
        rig.sockets.seat = p.g;
        b.add(p.g);
      }
      break;
    }
    case "handcart": {
      b.add(mesh(geo(`handcart:${cw}`, (m) => {
        bed(m, 0.8, 1.0, 0.5, body, trim);
        // goods: crates and a sack
        m.box(0.3, 0.26, 0.3, V.wood, [-0.14, 0.82, -0.1], [0, 0.2, 0], 0.05);
        m.box(0.26, 0.2, 0.26, V.darkWood, [0.18, 0.79, 0.12], [0, -0.3, 0], 0.05);
        m.ball(0.17, trim, [0.15, 0.92, -0.18], [1, 1.1, 1]);
        for (const s of [-1, 1]) m.cyl(0.025, 0.025, 0.95, V.darkWood, [s * 0.34, 0.6, -0.95], [Math.PI / 2 - 0.12, 0, 0], 6);
      })));
      addAxle(wheelPair("axle0", "hand", 0.36, 0.46, 0, 0.36, 0.05), 0.36);
      if (!parked) {
        const p = person("pusher", cw, "push", look);
        p.g.position.set(0, 0, -1.55);
        b.add(p.g);
        rig.pedals.push(...p.legs);
      }
      break;
    }
    case "bicycle":
    case "scooter": {
      const bike = kind === "bicycle";
      // Bike wheels are sized so a 1.3-tall rider on the saddle reaches the pedals (hip 0.44 above the rider group, feet at its base).
      const r = bike ? 0.4 : 0.22;
      const wb = bike ? 0.92 : 0.7;
      b.add(mesh(geo(`${kind}:frame:${cw}`, (m) => {
        if (bike) {
          m.cyl(0.03, 0.03, 0.95, body, [0, r + 0.22, 0], [Math.PI / 2 + 0.25, 0, 0], 6);
          m.cyl(0.03, 0.03, 0.6, body, [0, r + 0.3, -0.2], [0.2, 0, 0], 6);
          m.box(0.12, 0.05, 0.26, V.darkWood, [0, r + 0.44, -0.3], [0, 0, 0], 0.02);
          m.cyl(0.07, 0.07, 0.04, V.metal, [0, r + 0.02, -0.04], [0, 0, Math.PI / 2], 8);
          // basket on the back rack
          m.box(0.34, 0.2, 0.28, V.wood, [0, r + 0.32, -wb * 0.7], [0, 0, 0], 0.05);
        } else {
          // A retro scooter (D-113): a round engine cowl over the back wheel with bulging side panels, a floorboard with rubber strips
          // between them and a leg shield in front, a padded seat with piping, a rear rack and tail light, exhaust and kickstand.
          m.box(0.3, 0.1, 0.62, body, [0, r + 0.04, -0.02], [0, 0, 0], 0.04);
          m.box(0.34, 0.05, 0.44, "#3A3A40", [0, r + 0.11, 0.02], [0, 0, 0], 0.02);
          for (const x of [-0.1, 0, 0.1]) m.box(0.025, 0.012, 0.4, "#55555C", [x, r + 0.14, 0.02], [0, 0, 0], 0.004);
          m.ball(0.24, body, [0, r + 0.34, -0.36], [0.92, 0.85, 1.5]);
          for (const x of [-1, 1]) {
            m.ball(0.15, body, [x * 0.16, r + 0.27, -0.4], [0.55, 0.85, 1.45]);
            // A chrome strip along each side panel.
            m.box(0.012, 0.025, 0.36, V.metal, [x * 0.245, r + 0.3, -0.4], [0, 0, 0], 0.005);
          }
          m.box(0.42, 0.06, 0.06, trim, [0, r + 0.12, 0.25], [0, 0, 0], 0.02);
          m.box(0.4, 0.5, 0.05, body, [0, r + 0.38, 0.26], [-0.18, 0, 0], 0.05);
          m.box(0.3, 0.06, 0.03, trim, [0, r + 0.55, 0.27], [-0.18, 0, 0], 0.01);
          // The seat: a cushion with a trim piping band, on top of the cowl.
          m.box(0.26, 0.04, 0.44, trim, [0, r + 0.6, -0.33], [0, 0, 0], 0.015);
          m.box(0.25, 0.09, 0.42, "#4A2E22", [0, r + 0.66, -0.33], [0, 0, 0], 0.04);
          // Rear rack, tail light and number plate.
          for (const x of [-0.1, 0.1]) m.cyl(0.012, 0.012, 0.24, V.metal, [x, r + 0.56, -0.66], [Math.PI / 2, 0, 0], 5);
          m.cyl(0.012, 0.012, 0.22, V.metal, [0, r + 0.56, -0.78], [0, 0, Math.PI / 2], 5);
          m.box(0.12, 0.05, 0.04, "#E0402C", [0, r + 0.44, -0.72], [0, 0, 0], 0.015);
          m.box(0.16, 0.08, 0.015, "#FFF7E6", [0, r + 0.33, -0.73], [0.15, 0, 0], 0.01);
          m.cyl(0.035, 0.028, 0.34, V.metal, [0.17, r - 0.02, -0.46], [Math.PI / 2 - 0.15, 0, 0], 8);
          m.cyl(0.012, 0.012, 0.2, V.metal, [-0.12, r - 0.08, -0.05], [0, 0, 0.5], 5);
        }
      })));
      const steer = group("steer", 0, 0, wb / 2);
      steer.add(mesh(geo(`${kind}:fork:${cw}`, (m) => {
        if (bike) {
          m.cyl(0.03, 0.03, r * 1.3, V.metal, [0, r + 0.5 * r, 0], [0, 0, 0], 6);
          m.cyl(0.03, 0.03, 0.44, V.metal, [0, r * 1.9 + 0.12, 0], [0, 0, Math.PI / 2], 6);
          m.cyl(0.03, 0.03, 0.55, V.metal, [0, r + 0.3, 0.0], [0.0, 0, 0], 6);
          return;
        }
        // The scooter's front: a fender hugging the wheel, the steering column behind the shield, a round headset with a chrome-rimmed
        // headlight, handlebars with grips and two round mirrors.
        m.ball(0.14, body, [0, r * 2 + 0.01, 0.0], [0.62, 0.32, 1.5]);
        m.cyl(0.022, 0.022, 0.3, V.metal, [0, r + 0.12, -0.02], [0.15, 0, 0], 6);
        m.cyl(0.04, 0.04, 0.5, body, [0, r + 0.55, -0.1], [-0.18, 0, 0], 8);
        m.ball(0.12, body, [0, r + 0.84, -0.12], [1.35, 0.72, 1.15]);
        m.ring(0.075, 0.016, V.metal, [0, r + 0.86, 0.02], [0, 0, 0]);
        m.ball(0.065, V.lamp, [0, r + 0.86, 0.02], [1, 1, 0.6]);
        m.cyl(0.022, 0.022, 0.56, V.metal, [0, r + 0.9, -0.14], [0, 0, Math.PI / 2], 6);
        for (const x of [-1, 1]) {
          m.cyl(0.032, 0.032, 0.11, "#2B2B30", [x * 0.27, r + 0.9, -0.14], [0, 0, Math.PI / 2], 8);
          m.cyl(0.01, 0.01, 0.16, V.metal, [x * 0.18, r + 0.98, -0.15], [0, 0, x * 0.35], 4);
          m.ball(0.04, V.metal, [x * 0.21, r + 1.06, -0.15], [1, 1, 0.4]);
        }
      })));
      const front = wheelPair("axle1", `${kind}:f`, r, 0.0, 0, r, 0, 0.06);
      front.position.set(0, r, 0);
      steer.add(front);
      rig.axles.push({ g: front, r: r * PLAYER_SCALE });
      b.add(steer);
      rig.steer = steer;
      addAxle(wheelPair("axle0", `${kind}:b`, r, 0.0, 0, r, -wb / 2, 0.06), r);
      if (!parked) {
        // A scooter rider sits on the seat with still legs (a standing pose would swing them like a walker); a cyclist pedals.
        const p = person("rider", cw, bike ? "ride" : "sit", look);
        // Bike: hips on the saddle (0.44 up the rider = saddle height) and feet at pedal height. Scooter: standing on the deck.
        p.g.position.set(0, bike ? r + 0.02 : r + 0.72, bike ? -0.3 : -0.34);
        b.add(p.g);
        rig.sockets.seat = p.g;
        rig.pedals.push(...p.legs);
      }
      break;
    }
    case "market-trike": {
      b.add(mesh(geo(`trike:${cw}`, (m) => {
        // cargo box on two rear wheels with a striped awning, saddle and handlebar up front
        m.box(0.9, 0.42, 0.85, body, [0, 0.66, -0.55], [0, 0, 0], 0.1);
        m.box(0.94, 0.05, 0.9, trim, [0, 0.9, -0.55], [0, 0, 0], 0.02);
        for (const s of [-1, 1]) for (const z of [-0.2, -0.9]) m.cyl(0.022, 0.022, 0.55, V.darkWood, [s * 0.42, 1.16, z], [0, 0, 0], 6);
        m.box(1.0, 0.05, 0.98, V.canopy[0], [0, 1.45, -0.55], [0.08, 0, 0], 0.02);
        for (const k of [0, 1, 2, 3]) m.box(0.2, 0.052, 0.99, V.canopy[1], [-0.375 + k * 0.25, 1.452, -0.55], [0.08, 0, 0], 0.02);
        m.box(0.2, 0.06, 0.24, V.darkWood, [0, 0.72, 0.18], [0, 0, 0], 0.02);
        m.cyl(0.03, 0.03, 0.9, body, [0, 0.4, 0.1], [Math.PI / 2 - 0.2, 0, 0], 6);
        // goods: fruit crate
        m.box(0.3, 0.14, 0.3, V.wood, [0.2, 0.95, -0.5], [0, 0.3, 0], 0.04);
        m.ball(0.07, V.bodies[0], [0.16, 1.06, -0.52]);
        m.ball(0.07, V.bodies[2], [0.26, 1.06, -0.46]);
      })));
      addAxle(wheelPair("axle0", "trike:b", 0.3, 0.5, 0, 0.3, -0.55, 0.07), 0.3);
      const steer = group("steer", 0, 0, 0.62);
      const front = wheelPair("axle1", "trike:f", 0.3, 0.0, 0, 0.3, 0, 0.07);
      steer.add(front);
      steer.add(mesh(geo(`trike:fork:${cw}`, (m) => {
        m.cyl(0.03, 0.03, 0.4, V.metal, [0, 0.5, 0], [0, 0, 0], 6);
        m.cyl(0.03, 0.03, 0.5, V.metal, [0, 0.82, -0.05], [0, 0, Math.PI / 2], 6);
      })));
      rig.axles.push({ g: front, r: 0.3 * PLAYER_SCALE });
      b.add(steer);
      rig.steer = steer;
      if (!parked) {
        const p = person("rider", cw, "ride", look);
        // Hips (0.44 up the rider) on the saddle top at 0.74, so the legs hang to the pedal level instead of the seller standing on the saddle.
        p.g.position.set(0, 0.3, 0.18);
        b.add(p.g);
        rig.sockets.seat = p.g;
        rig.pedals.push(...p.legs);
      }
      break;
    }
    case "stagecoach": {
      b.add(mesh(geo(`coach:${cw}`, (m) => {
        // cabin with round windows, roof luggage, driver's box
        m.box(1.15, 0.95, 1.6, body, [0, 1.05, -0.3], [0, 0, 0], 0.22);
        m.box(1.25, 0.12, 1.7, trim, [0, 0.62, -0.3], [0, 0, 0], 0.04);
        m.box(1.2, 0.1, 1.7, V.darkWood, [0, 1.58, -0.3], [0, 0, 0], 0.04);
        for (const s of [-1, 1]) for (const z of [-0.6, 0.0]) m.box(0.04, 0.34, 0.4, "#BFE4F5", [s * 0.58, 1.18, z - 0.2], [0, 0, 0], 0.02);
        m.box(0.8, 0.3, 0.7, V.wood, [0, 1.78, -0.7], [0, 0, 0], 0.08);
        m.box(0.5, 0.22, 0.4, V.darkWood, [0.15, 1.74, -0.2], [0, 0.2, 0], 0.06);
        m.box(0.9, 0.1, 0.4, V.darkWood, [0, 1.0, 0.82], [0, 0, 0], 0.03);
        m.box(0.9, 0.4, 0.06, body, [0, 1.2, 1.0], [0, 0, 0], 0.03);
        m.cyl(0.025, 0.025, 1.7, V.darkWood, [0, 0.62, 1.55], [Math.PI / 2, 0, 0], 6);
        m.ball(0.07, V.lamp, [-0.62, 1.4, 0.45]);
        m.ball(0.07, V.lamp, [0.62, 1.4, 0.45]);
      })));
      addAxle(wheelPair("axle0", "coach:b", 0.5, 0.66, 0, 0.5, -0.8, 0.09), 0.5);
      addAxle(wheelPair("axle1", "coach:f", 0.4, 0.62, 0, 0.4, 0.5, 0.09), 0.4);
      for (const [i, x] of [-0.3, 0.3].entries()) {
        const a = animal(`animal${i}`, true, V.horses[(cw + i * 2) % V.horses.length], "#2B1B14");
        a.g.position.set(x, 0, 2.5 + i * 0.0);
        b.add(a.g);
        rig.legsA.push(a.legsA);
        rig.legsB.push(a.legsB);
      }
      if (!parked) {
        const p = person("driver", cw, "sit", look);
        p.g.position.set(0, 1.1, 0.82);
        rig.sockets.seat = p.g;
        b.add(p.g);
      }
      break;
    }
  }
  rig.root.scale.setScalar(PLAYER_SCALE);
  if (parked) bakeParked(rig, `${kind}:${cw}`);
  return rig;
}

/** A parked vehicle never moves: fold every part into one mesh (one draw call instead of four to nine). Wheels keep a resting angle. */
function bakeParked(rig: Rig, key: string): void {
  const merged = (() => {
    const k = `baked:${key}`;
    const hit = cache.get(k);
    if (hit) return hit;
    rig.root.updateMatrixWorld(true);
    const parts: BufferGeometry[] = [];
    rig.root.traverse((o) => {
      if (o instanceof Mesh) {
        const g = o.geometry.clone();
        // Bring the part into the root's local frame (the root's own scale stays on the root).
        const local = o.matrixWorld.clone().premultiply(rig.root.matrixWorld.clone().invert());
        g.applyMatrix4(local);
        parts.push(g);
      }
    });
    const g = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    cache.set(k, g);
    return g;
  })();
  const kids = [...rig.root.children];
  kids.forEach((c) => rig.root.remove(c));
  const m = mesh(merged);
  rig.root.add(m);
  rig.axles = [];
  rig.legsA = [];
  rig.legsB = [];
  rig.pedals = [];
  rig.steer = null;
}

/** Wheel spin, suspension bob, leg swing and steering for one frame. `odo` is distance travelled in world units. */
export function poseRig(rig: Rig, odo: number, v: number, t: number, steer: number, phase: number): void {
  for (const a of rig.axles) a.g.rotation.x = odo / a.r;
  if (rig.parked) return;
  const moving = Math.min(1, v / 2.5);
  rig.body.position.y = Math.sin(t * 9 + phase) * 0.012 * moving;
  rig.body.rotation.z = Math.sin(t * 6.3 + phase) * 0.012 * moving;
  const stride = (odo / PLAYER_SCALE) * 6.5;
  const swing = Math.sin(stride) * 0.55 * moving;
  // Each leg swings about its own hip (the pair groups sit at the animal's middle on the ground: turning those swung the legs round the
  // body, so the feet splayed out in front and behind instead of stepping).
  for (const g of rig.legsA) for (const leg of g.children) leg.rotation.x = swing;
  for (const g of rig.legsB) for (const leg of g.children) leg.rotation.x = -swing;
  rig.pedals.forEach((g, i) => {
    g.rotation.x = Math.sin(stride * (rig.kind === "handcart" ? 1 : 1.4) + (i ? Math.PI : 0)) * (rig.kind === "handcart" ? 0.6 : 0.7) * moving;
  });
  if (rig.steer) rig.steer.rotation.y = steer;
}

/**
 * Where each wheel touches the ground, in courier units (x to the right of travel, z forward, from the vehicle's origin), and how wide its tyre is.
 * Mirrors the `wheelPair` calls above, so the marks a vehicle leaves in the dirt are its own: a bicycle one thin line, a trike three, a cart two,
 * a stagecoach four.
 */
export const WHEEL_MARKS: Record<VehicleKind, ReadonlyArray<{ x: number; z: number; w: number }>> = {
  "donkey-cart": [-0.52, 0.52].map((x) => ({ x, z: -0.15, w: 0.1 })),
  "horse-wagon": [-0.58, 0.58].map((x) => ({ x, z: -0.15, w: 0.1 })),
  handcart: [-0.46, 0.46].map((x) => ({ x, z: 0.05, w: 0.1 })),
  bicycle: [
    { x: 0, z: -0.46, w: 0.08 },
    { x: 0, z: 0.46, w: 0.08 },
  ],
  scooter: [
    { x: 0, z: -0.35, w: 0.08 },
    { x: 0, z: 0.35, w: 0.08 },
  ],
  "market-trike": [
    { x: -0.5, z: -0.55, w: 0.1 },
    { x: 0.5, z: -0.55, w: 0.1 },
    { x: 0, z: 0.62, w: 0.1 },
  ],
  stagecoach: [
    { x: -0.66, z: -0.8, w: 0.12 },
    { x: 0.66, z: -0.8, w: 0.12 },
    { x: -0.62, z: 0.5, w: 0.12 },
    { x: 0.62, z: 0.5, w: 0.12 },
  ],
};
