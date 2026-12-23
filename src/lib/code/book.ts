/**
 * Pages for reading a file as a book (D-109). A page holds `rows` rows of `cols` characters; a line longer than a row wraps onto the
 * next rows, so pages break between lines, never inside one (a line longer than a whole page gets a page of its own). Tabs count as
 * TAB_WIDTH columns. Pure, so the reader and the tests agree on every page break.
 */

export const TAB_WIDTH = 4;

/** How many rows a line takes when wrapped at `cols`. */
export function rowsOf(line: string, cols: number): number {
  let width = 0;
  for (const ch of line) width += ch === "\t" ? TAB_WIDTH : 1;
  return Math.max(1, Math.ceil(width / Math.max(1, cols)));
}

/** The first line (0-based) of each page. Always at least one page, starting at line 0. */
export function paginate(lines: readonly string[], cols: number, rows: number): number[] {
  const starts = [0];
  let used = 0;
  for (let i = 0; i < lines.length; i++) {
    const need = rowsOf(lines[i], cols);
    if (used > 0 && used + need > rows) {
      starts.push(i);
      used = 0;
    }
    used += need;
  }
  return starts;
}

/** The page (0-based) a line (1-based, as symbols give it) is on. */
export function pageOfLine(starts: readonly number[], line: number): number {
  const i = line - 1;
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= i) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
