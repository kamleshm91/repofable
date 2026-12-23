# RepoFable — Data Model

This file is the source of truth for shared types. Mirror these in `src/types`. If you change anything here, update the types and log it in `decisions.md`.

All data structures are plain JSON-serializable objects (no classes, no Dates, no Maps).

## 1. IDs
- Repo id: `github:{owner}/{name}@{sha}`
- Folder id: `{repoId}:{path}/` (root folder path is empty, giving `{repoId}:/`)
- File id: `{repoId}:{path}`
- Symbol id: `{fileId}#{qualifiedName}@{startLine}`

IDs are stable across sessions and used as seeds for deterministic visuals.

## 2. Repo model

```ts
export type Language = 'javascript' | 'typescript' | 'tsx' | 'python' | 'other';

export interface RepoModel {
  schemaVersion: 1;
  id: string;                 // github:owner/name@sha
  source: {
    host: 'github';
    owner: string;
    name: string;
    ref: string;              // branch or tag requested
    sha: string;              // resolved commit
    url: string;
    defaultBranch: string;
  };
  fetchedAt: string;          // ISO timestamp
  root: FolderNode;
  stats: RepoStats;
  deepScan?: { scannedFiles: number; resolvedImports: number };   // set once a deep scan was applied (D-025)
}

export interface RepoStats {
  folderCount: number;
  fileCount: number;          // all included files, including those collapsed into synthetic folders
  totalBytes: number;
  languages: Partial<Record<Language, number>>;  // file counts
  truncated: boolean;         // true if the MAX_FILES cap was applied
  skippedCount: number;       // entries left out by ignore rules (also submodules and symlinks)
}

export interface FolderNode {
  kind: 'folder';
  id: string;
  path: string;               // '' for root
  name: string;
  depth: number;              // root = 0
  children: Array<FolderNode | FileNode>;  // sorted: folders first, then by name
  stats: { fileCount: number; totalBytes: number };
  synthetic?: boolean;        // true for "collection" folders made by the file cap. They have no children;
                              // their stats describe the files they stand in for
}

export type ParseStatus = 'unparsed' | 'parsed' | 'unsupported' | 'failed' | 'skipped_large';

export interface FileNode {
  kind: 'file';
  id: string;
  path: string;
  name: string;
  ext: string;                // without dot
  language: Language;
  bytes: number;
  sha: string;                // git blob sha
  loc?: number;               // non-blank lines; known after content is loaded
  parseStatus: ParseStatus;
  symbolCount?: number;       // known after parse or deep scan
  symbols?: SymbolNode[];     // present only after parse
  imports?: ImportRef[];      // present only after parse or deep scan
  isEntryPoint?: boolean;     // main/index/app heuristics
  git?: FileGitStats;         // Phase 10
}
```

## 3. Symbols

```ts
export type SymbolKind =
  | 'class' | 'function' | 'method' | 'component'
  | 'interface' | 'type' | 'enum' | 'constant';

export interface SymbolNode {
  kind: 'symbol';
  id: string;
  name: string;
  symbolKind: SymbolKind;
  startLine: number;          // 1-based, inclusive
  endLine: number;            // 1-based, inclusive
  exported: boolean;          // JS/TS: has `export`. Python: public by naming convention. Class members: publicly visible
  params?: string[];          // parameter names (`...rest`, `*args`; Python `self`/`cls` omitted)
  signature?: string;         // first line of the declaration
  doc?: string;               // leading doc comment, trimmed
  complexity?: number;        // optional cyclomatic estimate
  children?: SymbolNode[];    // methods inside a class
}

export interface ImportRef {
  specifier: string;          // as written, e.g. './utils'
  resolvedPath?: string;      // repo-relative path if it resolves inside the repo
  names?: string[];           // imported names if known
  external: boolean;          // true for packages outside the repo
}
```

Mapping for the town: a class becomes a floor, its methods become rooms on that floor. Top-level functions with no class go on a ground-floor "workshop" level as rooms.

## 4. Layout model

Produced by `layoutRepo(repoModel, options)`. Pure and deterministic.

```ts
export interface LayoutModel {
  schemaVersion: 1;
  repoId: string;
  bounds: { width: number; depth: number };   // world units, centered on origin
  districts: DistrictLayout[];
  lots: LotLayout[];
  roads: RoadSegment[];
  landmarks: Landmark[];                       // town squares (the market square first), town hall, greens
  decor: DecorPlacement[];                     // Phase 9
}

export interface DistrictLayout {
  folderId: string;
  path: string;
  level: number;                               // folder depth in the tree (root = 0)
  x: number; z: number;                        // center
  width: number; length: number;               // the folder's whole rectangle, nested districts included
  tint: number;                                // 0..1 hue shift, seeded from path
  label: string;
}

export type Archetype =
  | 'cottage' | 'townhouse' | 'tower' | 'barn'
  | 'hall' | 'workshop' | 'library' | 'shop' | 'cabin';

export type RoofStyle = 'gable' | 'hip' | 'cone' | 'flat' | 'dome';

export interface BuildingStyle {
  archetype: Archetype;
  roofStyle: RoofStyle;
  wallColor: string;                           // hex
  roofColor: string;                           // hex
  accentColor: string;                         // hex
  floors: number;                              // from symbol info if known, else from size
  seed: number;                                // uint32 derived from file id
}

export interface LotLayout {
  fileId: string;                              // a file id, or a synthetic collection folder id (cap placeholder)
  folderId: string;                            // the district the lot lies in
  x: number; z: number;                        // center
  width: number; length: number;               // footprint, axis-aligned in world space
  height: number;                              // style.floors * 3
  rotationY: number;                           // 0 (door faces +z) or PI (door faces -z); never a quarter turn. In a court (D-102) the door faces its lane
  style: BuildingStyle;
}

export interface RoadSegment {
  id: string;
  kind: 'street' | 'path' | 'bridge';          // a court's lanes (D-102) are streets: id `<folderId>#lane-<n>` or `#cross-<band>-<n>`, width 6.5
  points: Array<{ x: number; z: number }>;
  width: number;
  fromId?: string;                             // file or folder id
  toId?: string;
}

export interface Landmark {
  id: string;
  kind: 'square' | 'town_hall' | 'well' | 'fountain' | 'green';
  x: number; z: number;                        // square: centre of the market's own field (D-098); green: centre of its ground
  radius?: number;                             // square only: its size as a round square (the fountain and older layouts follow it); the paving's shape comes from width and length (D-108)
  width?: number; length?: number;             // green: its open ground (D-102); square: its whole field inside its streets, which the paving fills (D-108). Axis-aligned, clear of every street and house
  refId?: string;                              // e.g. entry point file id; green: the folder whose court it is; a neighbourhood square (D-111): the folder it belongs to (the market square has none)
}

export interface DecorPlacement {
  id: string;
  kind: 'tree' | 'well' | 'bush' | 'fence' | 'lamp' | 'flowerbed' | 'animal_spawn';
  x: number; z: number;
  scale: number;
  rotationY: number;
  variant: number;
  refId?: string;                              // data-driven decor points to its source node
}
```

## 5. History model (removed)

The commit-history feature and its `HistoryModel` were removed (D-040).

## 6. UI state (not persisted, not part of RepoModel)

```ts
export type ZoomLevel = 'town' | 'district' | 'building' | 'room';

export interface WorldState {
  zoomLevel: ZoomLevel;
  focusId: string | null;            // district, file, or symbol id
  hoverId: string | null;
  selectedSymbolId: string | null;
  timeIndex: number | null;          // null = latest
  quality: 'high' | 'medium' | 'low';
}
```

## 7. Example (tiny repo)

```json
{
  "schemaVersion": 1,
  "id": "github:acme/todo@a1b2c3d",
  "source": { "host": "github", "owner": "acme", "name": "todo", "ref": "main",
              "sha": "a1b2c3d", "url": "https://github.com/acme/todo", "defaultBranch": "main" },
  "fetchedAt": "2026-01-01T00:00:00.000Z",
  "root": {
    "kind": "folder", "id": "github:acme/todo@a1b2c3d:/", "path": "", "name": "todo", "depth": 0,
    "stats": { "fileCount": 2, "totalBytes": 1820 },
    "children": [
      { "kind": "folder", "id": "github:acme/todo@a1b2c3d:src/", "path": "src", "name": "src", "depth": 1,
        "stats": { "fileCount": 1, "totalBytes": 1200 },
        "children": [
          { "kind": "file", "id": "github:acme/todo@a1b2c3d:src/App.tsx", "path": "src/App.tsx",
            "name": "App.tsx", "ext": "tsx", "language": "tsx", "bytes": 1200,
            "sha": "e4f5", "parseStatus": "unparsed" }
        ] },
      { "kind": "file", "id": "github:acme/todo@a1b2c3d:README.md", "path": "README.md",
        "name": "README.md", "ext": "md", "language": "other", "bytes": 620,
        "sha": "9a8b", "parseStatus": "unsupported" }
    ]
  },
  "stats": { "folderCount": 2, "fileCount": 2, "totalBytes": 1820,
             "languages": { "tsx": 1, "other": 1 }, "truncated": false, "skippedCount": 0 }
}
```

## 8. Invariants (enforce in tests)
1. Every node id is unique within a repo.
2. `children` ordering is stable: folders first, then files, each sorted by name (case-insensitive, then by raw string for ties).
3. `folder.stats` equals the sum over its children (a file counts as 1 and its bytes; a synthetic folder contributes its preset stats).
4. Layout of the same `RepoModel` always yields byte-identical JSON.
5. No `lot` overlaps another `lot`. No lot lies outside its district (the district whose id is `lot.folderId`).
6. Every `lot.fileId` and `district.folderId` exists in the `RepoModel`. Every file and every synthetic collection folder has exactly one lot.
7. Symbol line ranges lie inside the file, and child ranges lie inside the parent range.

## 4b. VillagePlan (R1, `src/types/village.ts`)
Output of `planVillage(repo)` in `src/lib/village`. Plain JSON, deterministic. Units are meters. Fields: `streets` (polylines with kind main/lane/path/bridge/ford, carriageway width, sidewalk), `plots` and `buildings` (class from `docs/scale.md`, footprint, rotation with the door on local +z, door point, pad height), `districts` (top-level neighbourhoods with character), `props` (lamps, signposts, gate posts, fountain), `buffers` (hedge or wall polylines), `river`, `forest`, `terrain` (5 m heightfield) and `dropped` (must be empty). `LayoutModel` still feeds the orbit view until the planner is wired into the renderer.

## Town plan (G1)
`TownPlan`, `RoadEdge`, `TownBlock`, `TownBuilding`, `TownProp`, `Coast` live in `src/lib/town/types.ts` (render-side plan, not part of `RepoModel`). World frame: x east, z south (sea at +z), y up; a door faces (sin rotationY, cos rotationY).

## Town plan additions (P1, D-056 to D-058)
`TownPlan` (`src/lib/town/types.ts`) now also holds `plazaRow`, `plots: TownPlot[]`, `gardens: GardenItem[]` (kind, zone, rotated rectangle) and `fences: Fence[]` (one chain per plot, gate between the first and last point). `buildTerrainField(plan)` (`heightfield.ts`) returns the stamped heights and the 8-channel splat map. These are plan-side types; the repo model is unchanged.
