/**
 * The streets near a point, from a grid of their segments' extents: so a test against "every street" in a big town looks at a handful.
 * `near(x, z, r)` returns each street with a segment within about r of (x, z) (a superset: callers still measure the distance), in
 * input order; `near.indices` gives their indices instead.
 */
export function streetIndex<T extends { points: ReadonlyArray<{ x: number; z: number }>; width: number }>(streets: readonly T[], cell = 32): ((x: number, z: number, r: number) => T[]) & { indices: (x: number, z: number, r: number) => number[] } {
  const grid = new Map<number, number[]>();
  const key = (i: number, j: number) => i * 73856093 + j * 19349663;
  streets.forEach((st, si) => {
    for (let k = 1; k < st.points.length; k++) {
      const a = st.points[k - 1];
      const b = st.points[k];
      const pad = st.width / 2;
      for (let i = Math.floor((Math.min(a.x, b.x) - pad) / cell); i <= Math.floor((Math.max(a.x, b.x) + pad) / cell); i++)
        for (let j = Math.floor((Math.min(a.z, b.z) - pad) / cell); j <= Math.floor((Math.max(a.z, b.z) + pad) / cell); j++) {
          const kk = key(i, j);
          const list = grid.get(kk) ?? grid.set(kk, []).get(kk)!;
          if (list[list.length - 1] !== si) list.push(si);
        }
    }
  });
  const near = (x: number, z: number, r: number): number[] => {
    const seen = new Set<number>();
    for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++)
      for (let j = Math.floor((z - r) / cell); j <= Math.floor((z + r) / cell); j++) for (const si of grid.get(key(i, j)) ?? []) seen.add(si);
    return [...seen].sort((p, q) => p - q);
  };
  const fn = (x: number, z: number, r: number) => near(x, z, r).map((si) => streets[si]);
  return Object.assign(fn, { indices: near });
}

