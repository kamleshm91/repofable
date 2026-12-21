import type { FileNode, FolderNode, RepoModel, ScanResponse } from "@/types";

/**
 * The model with a deep scan's real `loc`, `symbolCount` and imports filled in. Returns null when the scan is for a
 * different commit. Pure: the same (model, scan) always gives the same result, so the layout built from it is
 * deterministic too (a different scan result is a different, equally deterministic, town).
 */
export function applyScan(repo: RepoModel, scan: ScanResponse): RepoModel | null {
  if (scan.sha !== repo.source.sha) return null;
  let resolved = 0;
  const visit = (folder: FolderNode): FolderNode => ({
    ...folder,
    children: folder.children.map((child): FolderNode | FileNode => {
      if (child.kind === "folder") return visit(child);
      const found = scan.files[child.path];
      if (!found) return child;
      resolved += found.imports.filter((i) => i.resolvedPath).length;
      return { ...child, loc: found.loc, symbolCount: found.symbolCount, imports: found.imports };
    }),
  });
  return { ...repo, root: visit(repo.root), deepScan: { scannedFiles: scan.scannedFiles, resolvedImports: resolved } };
}

export interface DependencyLinks {
  /** Files this one imports, as file ids. */
  out: string[];
  /** Files that import this one, as file ids. */
  in: string[];
}

/** Import edges between the model's files, by file id, with duplicates and self-imports removed and order stable. */
export function buildDependencyGraph(repo: RepoModel): { links: Map<string, DependencyLinks>; edgeCount: number } {
  const byPath = new Map<string, FileNode>();
  const walk = (folder: FolderNode) => {
    for (const child of folder.children) {
      if (child.kind === "folder") walk(child);
      else byPath.set(child.path, child);
    }
  };
  walk(repo.root);
  const links = new Map<string, DependencyLinks>();
  const ensure = (id: string) => {
    let l = links.get(id);
    if (!l) links.set(id, (l = { out: [], in: [] }));
    return l;
  };
  let edgeCount = 0;
  for (const file of byPath.values()) {
    const seen = new Set<string>();
    for (const imp of file.imports ?? []) {
      const target = imp.resolvedPath ? byPath.get(imp.resolvedPath) : undefined;
      if (!target || target.id === file.id || seen.has(target.id)) continue;
      seen.add(target.id);
      ensure(file.id).out.push(target.id);
      ensure(target.id).in.push(file.id);
      edgeCount++;
    }
  }
  return { links, edgeCount };
}
