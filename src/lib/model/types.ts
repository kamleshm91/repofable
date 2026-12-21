/** One entry of GitHub's recursive git tree, reduced to what we use. */
export interface RawTreeEntry {
  path: string;
  type: "blob" | "tree" | "commit";
  mode?: string;
  size?: number;
  sha: string;
}

export interface RepoMeta {
  owner: string;
  name: string;
  ref: string;
  sha: string;
  url: string;
  defaultBranch: string;
  /** Injected so the builder stays pure. */
  fetchedAt: string;
}

export interface BuildOptions {
  /** Cap on individually represented files (docs/architecture.md section 5). */
  maxFiles?: number;
}
