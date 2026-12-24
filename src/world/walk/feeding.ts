import type { Animal } from "../life";
import { PLAYER_SCALE } from "./state";

/*
 * Feeding the animals (D-106). An animal's walk is a pure function of time (`animalPose`), so being fed pauses its own clock: it stops
 * where it is, turns to the courier and eats for FEED_TIME. Then a dog or cat follows the courier for FOLLOW_TIME (D-107, D-117),
 * walking in the courier's footsteps, and walks back along its own steps to where it was fed; other animals go back to grazing. Its clock stays stopped for the whole outing, so it
 * picks up its walk from that very spot. Plain module state, like `ride`: written by the interaction, read by the herd and the
 * effects layer.
 */

/** Seconds an animal eats; seconds it follows the courier after; how long it stays full once it is back on its path. */
export const FEED_TIME = 4.5;
/** How long a fed dog or cat tags along before it wanders off home (D-117: a short while, not a minute). */
export const FOLLOW_TIME = 25;
/** Only pets follow the courier after a meal (D-117); sheep, cows and hens eat and go back to grazing where they are. */
export const FOLLOWS = new Set(["dog", "cat"]);
export const FULL_TIME = 20;

const S = PLAYER_SCALE;
/** A follower can outrun a running courier (3.9) a little, so it keeps up on foot; a vehicle leaves it behind. */
export const FOLLOW_SPEED = 4.4 * S;
/** Further than this from the courier and it gives up and goes home. */
export const LOSE_DIST = 45 * S;
/** How far behind the courier, along the trail, the first follower walks; each next one walks GAP further back, a little to the side. */
const KEEP = 1.7 * S;
const GAP = 0.85 * S;
const SIDE = 0.4 * S;
/** Breadcrumb spacing for the courier's trail and a follower's own steps, and their caps (pairs of x, z). */
const CRUMB = 0.8 * S;
const TRAIL_MAX = 300;
const STEPS_MAX = 600;
const ARRIVE = 0.15 * S;
/** The courier jumped (a door, a new spot): the trail starts again. */
const JUMP = 20 * S;

/** A fed animal's walk with the courier: where it is, and the steps it took, to walk back by. */
export interface Outing {
  x: number;
  z: number;
  heading: number;
  moving: boolean;
  phase: "follow" | "home";
  until: number;
  /** Its place in the line behind the courier. */
  slot: number;
  /** Its own steps since it left its path, x and z pairs, oldest first. */
  steps: number[];
}

export interface FeedEntry {
  /** When this feed started (the herd's clock). */
  t0: number;
  /** Seconds of its clock held back by earlier feeds. */
  base: number;
  /** Heading it eats at: facing the courier. */
  face: number;
  food: Food;
  /** Where it stands and how big it is, kept up to date by the herd for the effects layer. */
  x: number;
  z: number;
  size: number;
  /** Its walk with the courier, from the end of the meal until it is home (D-107). */
  outing?: Outing;
  /** When it was back on its path; its clock runs again from then. */
  end?: number;
}

export interface Food {
  /** "sheep", "goat", "cow", "dog", "cat" or "hen". */
  animal: string;
  /** What the prompt offers: "some hay", "a biscuit". */
  what: string;
  /** Colour of the little pile on the ground. */
  color: string;
}

export const feeding = {
  entries: new Map<string, FeedEntry>(),
  /** Animals fed this session. */
  count: 0,
  /** The herd's clock at its last frame (interactions happen between frames). */
  now: 0,
  /** Where the courier walked lately, x and z pairs, oldest first: followers walk in these footsteps, so they go round houses too. */
  trail: [] as number[],
};

/** What an animal is called and what it eats. A goat is a tan sheep in the walk world (see life.ts COATS). */
export function foodFor(a: Pick<Animal, "species" | "color">): Food | null {
  switch (a.species) {
    case "sheep":
      return a.color.toLowerCase() === "#d9b38c" ? { animal: "goat", what: "some hay", color: "#d8b25a" } : { animal: "sheep", what: "some hay", color: "#d8b25a" };
    case "cow":
      return { animal: "cow", what: "some hay", color: "#d8b25a" };
    case "dog":
      return { animal: "dog", what: "a biscuit", color: "#b5743a" };
    case "cat":
      return { animal: "cat", what: "a fish", color: "#8fb3c9" };
    case "chicken":
      return { animal: "hen", what: "some grain", color: "#e8cf7a" };
    default:
      // Townspeople are not fed.
      return null;
  }
}

export const feedLabel = (f: Food): string => `Feed the ${f.animal} ${f.what}`;

/** The animal's own clock at town time t, whether it is eating now, and how far through the meal it is (0 to 1). */
export function feedClock(e: FeedEntry | undefined, t: number): { tau: number; eating: boolean; u: number } {
  if (!e) return { tau: t, eating: false, u: 0 };
  // Held from the meal until it is home again.
  const held = Math.min(Math.max(t - e.t0, 0), (e.end ?? Infinity) - e.t0);
  return { tau: t - e.base - held, eating: t >= e.t0 && t < e.t0 + FEED_TIME, u: (t - e.t0) / FEED_TIME };
}

/** Can it be fed at t (back on its path and no longer full)? */
export const hungry = (e: FeedEntry | undefined, t: number): boolean => !e || (e.end !== undefined && t - e.end >= FULL_TIME);

/** Starts a meal: its clock stops now, and it turns to face `face`. Returns false when it is still full. */
export function startFeed(id: string, food: Food, t: number, face: number, at: { x: number; z: number; size: number }): boolean {
  const prev = feeding.entries.get(id);
  if (!hungry(prev, t)) return false;
  feeding.entries.set(id, { t0: t, base: prev ? prev.base + (prev.end! - prev.t0) : 0, face, food, ...at });
  feeding.count++;
  return true;
}

/** Adds the courier's position to the trail when they have moved a step from the last one; a jump starts the trail again. */
export function trailPush(trail: number[], x: number, z: number): void {
  const n = trail.length;
  const d = n ? Math.hypot(x - trail[n - 2], z - trail[n - 1]) : Infinity;
  if (d > JUMP) trail.length = 0;
  if (d < CRUMB) return;
  trail.push(x, z);
  if (trail.length > TRAIL_MAX * 2) trail.splice(0, 2);
}

/**
 * The point `back` metres behind the head (the courier), measured along the trail, and the trail's direction there (towards the
 * head). When the trail is shorter, its oldest point.
 */
export function trailPoint(trail: readonly number[], hx: number, hz: number, back: number): { x: number; z: number; dx: number; dz: number } {
  let ax = hx;
  let az = hz;
  let left = back;
  let dx = 0;
  let dz = 1;
  for (let i = trail.length - 2; i >= 0; i -= 2) {
    const bx = trail[i];
    const bz = trail[i + 1];
    const len = Math.hypot(ax - bx, az - bz);
    if (len > 1e-6) {
      dx = (ax - bx) / len;
      dz = (az - bz) / len;
    }
    if (len >= left) return { x: ax - dx * left, z: az - dz * left, dx, dz };
    left -= len;
    ax = bx;
    az = bz;
  }
  return { x: ax, z: az, dx, dz };
}

/** The first place in line no follower holds. */
export function freeSlot(entries: Iterable<FeedEntry>): number {
  const used = new Set<number>();
  for (const e of entries) if (e.outing?.phase === "follow") used.add(e.outing.slot);
  let s = 0;
  while (used.has(s)) s++;
  return s;
}

/** Starts the walk with the courier at the end of the meal, from where it ate. */
export function startOuting(e: FeedEntry, x: number, z: number, slot: number): Outing {
  const o: Outing = { x, z, heading: e.face, moving: false, phase: "follow", until: e.t0 + FEED_TIME + FOLLOW_TIME, slot, steps: [] };
  e.outing = o;
  return o;
}

/** Walks toward a point at up to `speed`; returns the distance that was left before the step. */
function walkTo(o: Outing, x: number, z: number, speed: number, dt: number): number {
  const dx = x - o.x;
  const dz = z - o.z;
  const d = Math.hypot(dx, dz);
  o.moving = d > ARRIVE;
  if (!o.moving) return d;
  const step = Math.min(d, speed * dt);
  o.x += (dx / d) * step;
  o.z += (dz / d) * step;
  o.heading = Math.atan2(dx, dz);
  return d;
}

/**
 * One frame of an outing. Following: it walks to its place in line on the courier's trail, slowing as it gets there, and keeps its
 * own steps. It turns for home when its time is up or the courier is too far away (rode off). Home: back along its own steps, newest
 * first, to `home`, the spot on its path where it was fed. Returns true once it is there.
 */
export function stepOuting(o: Outing, home: { x: number; z: number }, head: { x: number; z: number }, trail: readonly number[], t: number, dt: number): boolean {
  if (o.phase === "follow") {
    if (t >= o.until || Math.hypot(head.x - o.x, head.z - o.z) > LOSE_DIST) o.phase = "home";
    else {
      const p = trailPoint(trail, head.x, head.z, KEEP + o.slot * GAP);
      const side = o.slot === 0 ? 0 : (o.slot % 2 ? 1 : -1) * SIDE;
      const tx = p.x + p.dz * side;
      const tz = p.z - p.dx * side;
      const gap = Math.hypot(tx - o.x, tz - o.z);
      walkTo(o, tx, tz, Math.min(FOLLOW_SPEED, 0.6 * S + gap * 2.5), dt);
      const n = o.steps.length;
      if (!n || Math.hypot(o.x - o.steps[n - 2], o.z - o.steps[n - 1]) >= CRUMB) {
        o.steps.push(o.x, o.z);
        // A very long walk forgets its first steps; from the oldest it remembers it walks straight home.
        if (o.steps.length > STEPS_MAX * 2) o.steps.splice(0, 2);
      }
      return false;
    }
  }
  const n = o.steps.length;
  const tx = n ? o.steps[n - 2] : home.x;
  const tz = n ? o.steps[n - 1] : home.z;
  const left = walkTo(o, tx, tz, FOLLOW_SPEED * 0.6, dt);
  if (left > ARRIVE) return false;
  if (n) {
    o.steps.length = n - 2;
    o.moving = true;
    return false;
  }
  return true;
}
