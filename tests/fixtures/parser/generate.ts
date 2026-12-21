/** Builds a source file of roughly `lines` lines, for timing tests. */
export function generateTypeScript(lines: number): string {
  const out: string[] = ['import { x } from "./x";', ""];
  let i = 0;
  while (out.length < lines) {
    out.push(
      `/** Function number ${i}. */`,
      `export function fn${i}(a: number, b: string): number {`,
      `  const total = a + b.length;`,
      `  if (total > ${i}) {`,
      `    return total * 2;`,
      `  }`,
      `  return [1, 2, 3].map((n) => n + total).reduce((s, n) => s + n, 0);`,
      `}`,
      "",
      `export class Box${i} {`,
      `  value = ${i};`,
      `  get(): number {`,
      `    return this.value;`,
      `  }`,
      `}`,
      "",
    );
    i++;
  }
  // End on a non-blank line so the file has exactly `lines` lines.
  return [...out.slice(0, lines - 1), "// end"].join("\n");
}

export function generatePython(lines: number): string {
  const out: string[] = ["import os", ""];
  let i = 0;
  while (out.length < lines) {
    out.push(
      `def fn${i}(a, b=1):`,
      `    """Function ${i}."""`,
      `    total = a + b`,
      `    if total > ${i}:`,
      `        return total * 2`,
      `    return sum(n + total for n in range(3))`,
      "",
      `class Box${i}:`,
      `    def get(self):`,
      `        return ${i}`,
      "",
    );
    i++;
  }
  return [...out.slice(0, lines - 1), "# end"].join("\n");
}
