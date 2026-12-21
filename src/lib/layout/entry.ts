import type { FileNode, FolderNode } from "@/types";
import { compareStrings } from "./sort";

// Lower is better. Most projects start at `main`, then `index`.
const NAME_PRIORITY = ["main", "index", "app", "server", "__main__"];

function priority(file: FileNode): number {
  const base = file.name.slice(0, file.name.length - (file.ext ? file.ext.length + 1 : 0)).toLowerCase();
  const i = NAME_PRIORITY.indexOf(base);
  return i < 0 ? NAME_PRIORITY.length : i;
}

/**
 * Picks the one file that becomes the town hall: the shallowest entry-point candidate,
 * then by name priority, then by path so the choice is fully deterministic.
 */
export function pickEntryPoint(root: FolderNode): FileNode | null {
  let best: FileNode | null = null;
  const depthOf = (f: FileNode) => f.path.split("/").length;
  const better = (a: FileNode, b: FileNode) =>
    depthOf(a) - depthOf(b) || priority(a) - priority(b) || compareStrings(a.path, b.path);

  const visit = (folder: FolderNode) => {
    for (const child of folder.children) {
      if (child.kind === "folder") visit(child);
      else if (child.isEntryPoint && (!best || better(child, best) < 0)) best = child;
    }
  };
  visit(root);
  return best;
}
