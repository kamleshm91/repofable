import type { Animal } from "../life";

/*
 * Feeding the animals (D-106). An animal's walk is a pure function of time (`animalPose`), so being fed pauses its own clock: it stops
 * where it is, turns to the courier, eats for FEED_TIME, then walks on from that very spot (its clock runs FEED_TIME behind the town's
 * from then on). Plain module state, like `ride`: written by the interaction, read by the herd and the effects layer.
 */

/** Seconds an animal eats, and how long it stays full (no prompt to feed it again) after it starts. */
export const FEED_TIME = 4.5;
export const FULL_TIME = 40;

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
  const held = Math.min(Math.max(t - e.t0, 0), FEED_TIME);
  return { tau: t - e.base - held, eating: t >= e.t0 && t < e.t0 + FEED_TIME, u: (t - e.t0) / FEED_TIME };
}

/** Can it be fed at t (not eating, not still full)? */
export const hungry = (e: FeedEntry | undefined, t: number): boolean => !e || t - e.t0 >= FULL_TIME;

/** Starts a meal: its clock stops now, and it turns to face `face`. Returns false when it is still full. */
export function startFeed(id: string, food: Food, t: number, face: number, at: { x: number; z: number; size: number }): boolean {
  const prev = feeding.entries.get(id);
  if (!hungry(prev, t)) return false;
  feeding.entries.set(id, { t0: t, base: prev ? prev.base + FEED_TIME : 0, face, food, ...at });
  feeding.count++;
  return true;
}
