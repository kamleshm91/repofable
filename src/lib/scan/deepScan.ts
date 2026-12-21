import { createGunzip } from "node:zlib";
import { Readable } from "node:stream";
import { MAX_PARSE_BYTES } from "@/lib/github/ignore";
import { parseFile } from "@/lib/parser";
import type { FileNode, FolderNode, ScanFile } from "@/types";
import { readTar } from "./tar";
import { resolveImports } from "./resolveImports";
import type { SymbolNode } from "@/types";

export interface ScanOutput {
  files: Record<string, ScanFile>;
  scannedFiles: number;
  skippedFiles: number;
}

/** Every file of the model with its language, by path. Collections have no entry: their files are not individual houses. */
export function filesOf(root: FolderNode): Map<string, FileNode> {
  const out = new Map<string, FileNode>();
  const walk = (folder: FolderNode) => {
    for (const child of folder.children) {
      if (child.kind === "folder") walk(child);
      else out.set(child.path, child);
    }
  };
  walk(root);
  return out;
}

const countSymbols = (symbols: readonly SymbolNode[]): number => symbols.reduce((n, s) => n + 1 + countSymbols(s.children ?? []), 0);

/**
 * Streams a gzipped tarball and extracts `loc`, `symbolCount` and resolved imports for every supported file the
 * model knows. Only one file is held in memory at a time. `yieldEvery` lets a long scan hand the event loop back.
 */
export async function deepScan(tarball: AsyncIterable<Uint8Array>, root: FolderNode): Promise<ScanOutput> {
  const known = filesOf(root);
  const paths = new Set(known.keys());
  const gunzip = createGunzip();
  const decompressed = Readable.from(tarball as AsyncIterable<Buffer>).pipe(gunzip) as AsyncIterable<Uint8Array>;

  const files: Record<string, ScanFile> = {};
  let scanned = 0;
  let skipped = 0;
  let sinceYield = 0;
  for await (const entry of readTar(decompressed, MAX_PARSE_BYTES)) {
    const node = known.get(entry.path);
    if (!node || node.language === "other") continue;
    if (!entry.data) {
      skipped++;
      continue;
    }
    const result = await parseFile(node.language, new TextDecoder().decode(entry.data), { fileId: node.id });
    if (result.parseStatus === "failed" || result.parseStatus === "skipped_large") {
      skipped++;
      continue;
    }
    files[entry.path] = {
      loc: result.loc,
      // A file with no symbols keeps `symbolCount` 0, which the layout reads as a flat building.
      symbolCount: countSymbols(result.symbols),
      imports: resolveImports(entry.path, result.imports, paths),
    };
    scanned++;
    if (++sinceYield >= 50) {
      sinceYield = 0;
      await new Promise<void>((r) => setImmediate(r));
    }
  }
  return { files, scannedFiles: scanned, skippedFiles: skipped };
}
