/** Which scale-bible category a model file belongs to, by name. Files with no entry are not audited (rocks, bushes, kit pieces, animated rigs' helpers). */
const BUILDING_FAMILY: Record<string, string> = {
  cottage: "cottage",
  townhouse: "townhouse",
  barn: "barn",
  hall: "hall",
  workshop: "cottage",
  library: "hall",
  shop: "townhouse",
  cabin: "hut",
  tower: "tower",
  "town-hall": "town_hall",
};
const OTHER: Array<[RegExp, string]> = [
  [/^(villager|courier)/, "character"],
  [/^sheep/, "sheep"],
  [/^dog/, "dog"],
  [/^cat/, "cat"],
  [/^chicken/, "chicken"],
  [/^cart/, "cart"],
  [/^horse/, "horse"],
  [/^lamp/, "lamp"],
  [/^tree-/, "tree"],
  [/^bench/, "bench"],
  [/^stall/, "stall"],
  [/^well/, "well"],
  [/^fountain/, "fountain"],
  [/^(signpost|district-sign)/, "signpost"],
];

export function modelCategory(file: string): string | null {
  const name = file.replace(/\.glb$/, "");
  if (name.endsWith("-far")) return null; // far LODs are stand-ins at the same size; only the near model is audited
  if (name === "town-hall") return "town_hall";
  const family = /^([a-z]+)-[a-f]$/.exec(name)?.[1];
  if (family && BUILDING_FAMILY[family]) return BUILDING_FAMILY[family];
  for (const [re, cat] of OTHER) if (re.test(name)) return cat;
  return null;
}
