export type Vec3 = [number, number, number];

/**
 * A bridge-like arc between two points: a quadratic curve that rises in proportion to the distance, so a
 * long link clears the roofs between its ends and a short one stays low.
 */
export function arcPoints(a: Vec3, b: Vec3, segments = 12): Vec3[] {
  const dist = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const rise = Math.min(60, 3 + dist * 0.22);
  const mid: Vec3 = [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + rise, (a[2] + b[2]) / 2];
  const out: Vec3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * mid[0] + t * t * b[0], u * u * a[1] + 2 * u * t * mid[1] + t * t * b[1], u * u * a[2] + 2 * u * t * mid[2] + t * t * b[2]]);
  }
  return out;
}

/** Keeps at most `max` of `items`, evenly spread, so a cap thins every district alike instead of cutting off the town's far side. */
export function spread<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max) return [...items];
  const out: T[] = [];
  const step = items.length / max;
  for (let i = 0; i < max; i++) out.push(items[Math.floor(i * step)]);
  return out;
}
