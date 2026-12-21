/** Code-unit string comparison: independent of locale, so results never differ between machines. */
export const compareStrings = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Sorts a copy of `items` by `compare`, breaking ties by original index.
 * Array.prototype.sort is stable in modern engines; the explicit tie-break makes the
 * guarantee independent of that.
 */
export function stableSort<T>(items: readonly T[], compare: (a: T, b: T) => number): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((x, y) => compare(x.item, y.item) || x.index - y.index)
    .map((x) => x.item);
}
