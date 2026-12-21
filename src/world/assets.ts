// GENERATED from the Blender build output (blender/scripts/buildings.py). Model units: 1 = 1 m, +Z front, pivot at base center.
export interface BuildingAsset { name: string; archetype: string; variant: string; tris: number; farTris: number; width: number; depth: number; height: number; /** Door position relative to the pivot (front face). */ doorZ: number; }
export const BUILDING_ASSETS: readonly BuildingAsset[] = [
  { name: "townhouse-a", archetype: "townhouse", variant: "a", tris: 2514, farTris: 32, width: 2.63, depth: 3.44, height: 4.02, doorZ: 1.81 },
  { name: "townhouse-b", archetype: "townhouse", variant: "b", tris: 2790, farTris: 32, width: 3.14, depth: 3.44, height: 5.22, doorZ: 1.81 },
  { name: "townhouse-c", archetype: "townhouse", variant: "c", tris: 2514, farTris: 32, width: 2.63, depth: 3.44, height: 4.02, doorZ: 1.81 },
  { name: "barn-a", archetype: "barn", variant: "a", tris: 1892, farTris: 32, width: 4.08, depth: 5.18, height: 3.17, doorZ: 2.75 },
  { name: "hall-a", archetype: "hall", variant: "a", tris: 3808, farTris: 32, width: 4.85, depth: 3.93, height: 6.93, doorZ: 2.16 },
  { name: "workshop-a", archetype: "workshop", variant: "a", tris: 2634, farTris: 32, width: 4.05, depth: 3.39, height: 2.73, doorZ: 1.89 },
  { name: "library-a", archetype: "library", variant: "a", tris: 3696, farTris: 32, width: 4.26, depth: 3.73, height: 4.09, doorZ: 2.00 },
  { name: "shop-a", archetype: "shop", variant: "a", tris: 3058, farTris: 32, width: 3.65, depth: 3.25, height: 3.96, doorZ: 1.84 },
  { name: "cabin-a", archetype: "cabin", variant: "a", tris: 2362, farTris: 32, width: 3.25, depth: 2.86, height: 2.97, doorZ: 1.54 },
  { name: "tower-a", archetype: "tower", variant: "a", tris: 2258, farTris: 32, width: 3.11, depth: 3.29, height: 7.25, doorZ: 1.69 },
  { name: "barn-b", archetype: "barn", variant: "b", tris: 2428, farTris: 32, width: 4.08, depth: 5.58, height: 3.17, doorZ: 2.75 },
  { name: "hall-b", archetype: "hall", variant: "b", tris: 5392, farTris: 32, width: 8.49, depth: 3.93, height: 6.93, doorZ: 2.16 },
  { name: "workshop-b", archetype: "workshop", variant: "b", tris: 3190, farTris: 32, width: 5.50, depth: 3.39, height: 2.73, doorZ: 1.89 },
  { name: "library-b", archetype: "library", variant: "b", tris: 3470, farTris: 32, width: 4.26, depth: 3.67, height: 5.00, doorZ: 1.94 },
  { name: "shop-b", archetype: "shop", variant: "b", tris: 2734, farTris: 32, width: 3.65, depth: 3.25, height: 3.96, doorZ: 1.84 },
  { name: "cabin-b", archetype: "cabin", variant: "b", tris: 2934, farTris: 32, width: 3.97, depth: 3.02, height: 2.97, doorZ: 1.70 },
  { name: "tower-b", archetype: "tower", variant: "b", tris: 2822, farTris: 32, width: 2.70, depth: 3.06, height: 8.60, doorZ: 1.69 },
  { name: "barn-c", archetype: "barn", variant: "c", tris: 2254, farTris: 32, width: 4.80, depth: 5.18, height: 3.40, doorZ: 2.75 },
  { name: "hall-c", archetype: "hall", variant: "c", tris: 4586, farTris: 32, width: 4.85, depth: 3.94, height: 5.18, doorZ: 2.17 },
  { name: "workshop-c", archetype: "workshop", variant: "c", tris: 2854, farTris: 32, width: 4.05, depth: 3.44, height: 2.95, doorZ: 1.93 },
  { name: "library-c", archetype: "library", variant: "c", tris: 3232, farTris: 32, width: 5.12, depth: 3.67, height: 4.00, doorZ: 1.94 },
  { name: "shop-c", archetype: "shop", variant: "c", tris: 2802, farTris: 32, width: 3.65, depth: 3.25, height: 3.96, doorZ: 1.84 },
  { name: "cabin-c", archetype: "cabin", variant: "c", tris: 2394, farTris: 32, width: 3.97, depth: 2.83, height: 2.97, doorZ: 1.51 },
  { name: "tower-c", archetype: "tower", variant: "c", tris: 868, farTris: 32, width: 2.78, depth: 3.00, height: 7.63, doorZ: 1.61 },
  { name: "town-hall", archetype: "town_hall", variant: "a", tris: 6446, farTris: 32, width: 5.56, depth: 6.50, height: 12.40, doorZ: 3.72 },
  { name: "cottage-a", archetype: "cottage", variant: "a", tris: 2338, farTris: 76, width: 3.94, depth: 3.03, height: 2.85, doorZ: 1.61 },
  { name: "cottage-b", archetype: "cottage", variant: "b", tris: 3004, farTris: 76, width: 3.75, depth: 3.13, height: 3.37, doorZ: 1.66 },
  { name: "cottage-c", archetype: "cottage", variant: "c", tris: 3528, farTris: 76, width: 5.05, depth: 3.55, height: 2.86, doorZ: 2.14 },
];

export type AssetLevel = "near" | "far";
export const assetPath = (name: string, level: AssetLevel) => `/models/${name}${level === "far" ? "-far" : ""}.glb`;
