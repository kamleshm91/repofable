import { hash32 } from "@/lib/layout/random";
import type { FileNode, FolderNode } from "@/types";
import { itemPrice } from "./economy";
import type { ShopKind } from "./goods";
import type { Trade } from "./marketPlan";

/*
 * A shop's menu (D-121): what the courier can take from a stall, kiosk or cart. It is the shop's folder, read as stock: one item per
 * file (the biggest first), named as something the trade sells and labelled with the file it comes from, its size as the item's
 * weight. The same folder always stocks the same shelf. Pure: built from the repository model alone.
 */

export interface MenuItem {
  /** Unique within the menu: the file id. */
  id: string;
  /** What it is: "Sourdough loaf", "Mint chip". */
  name: string;
  /** The file it is made from. */
  fileId: string;
  file: string;
  path: string;
  bytes: number;
  /** In coins, from the file's size (D-122). */
  price: number;
}

export interface Menu {
  /** The seller's greeting. */
  greeting: string;
  /** What the shop is: "Bakery", "Ice-cream cart". */
  title: string;
  items: MenuItem[];
}

/** At most this many items on a menu: a counter holds a shelf, not a warehouse. */
export const MENU_MAX = 8;

const GOODS: Record<Trade, readonly string[]> = {
  fruit: ["Apples", "Mangoes", "Pears", "Oranges", "Plums", "Cherries", "Peaches", "Grapes", "Lemons", "Apricots"],
  bakery: ["Sourdough loaf", "Croissant", "Cinnamon bun", "Pretzel", "Apple pie", "Baguette", "Seed roll", "Custard tart", "Rye bread", "Scone"],
  books: ["Hardback novel", "Atlas", "Book of poems", "Field guide", "Cookbook", "Storybook", "Almanac", "Notebook", "Travel journal", "Dictionary"],
  remedies: ["Honey tonic", "Herbal tea", "Lavender salve", "Ginger syrup", "Chamomile drops", "Peppermint oil", "Rosehip jam", "Elder balm", "Sage bundle", "Mint pastilles"],
  flowers: ["Tulips", "Sunflowers", "Daisies", "Roses", "Lilies", "Peonies", "Lavender", "Marigolds", "Irises", "Dahlias"],
  pottery: ["Glazed jug", "Tea bowl", "Flower vase", "Mug", "Serving plate", "Olive dish", "Teapot", "Planter", "Salt pig", "Butter dish"],
  cloth: ["Wool scarf", "Linen shirt", "Tea towel", "Sun hat", "Patchwork quilt", "Apron", "Tote bag", "Knitted socks", "Table cloth", "Bandana"],
};
const FLAVOURS = ["Vanilla", "Strawberry", "Mint chip", "Chocolate", "Pistachio", "Lemon sorbet", "Salted caramel", "Mango", "Raspberry ripple", "Coffee"];
const BOUQUETS = ["Rose bouquet", "Daisy bunch", "Tulip posy", "Sunflower bunch", "Wildflower posy", "Lily bouquet", "Lavender bunch", "Peony posy"];

const TITLE: Record<Trade, string> = { fruit: "Fruit stall", bakery: "Bakery", books: "Bookshop", remedies: "Apothecary", flowers: "Flower stall", pottery: "Pottery", cloth: "Cloth stall" };

function namesFor(kind: ShopKind, trade: Trade): readonly string[] {
  if (kind === "icecream") return FLAVOURS;
  if (kind === "flowercart") return BOUQUETS;
  return GOODS[trade];
}

export function shopTitle(kind: ShopKind, trade: Trade): string {
  if (kind === "icecream") return "Ice-cream cart";
  if (kind === "flowercart") return "Flower barrow";
  return kind === "kiosk" ? `${TITLE[trade]} kiosk` : TITLE[trade];
}

/** Every file under a folder, depth first. */
function filesUnder(folder: FolderNode, out: FileNode[] = []): FileNode[] {
  for (const c of folder.children) {
    if (c.kind === "file") out.push(c);
    else filesUnder(c, out);
  }
  return out;
}

/** Finds a folder by id. */
export function findFolder(root: FolderNode, id: string): FolderNode | null {
  if (root.id === id) return root;
  for (const c of root.children) {
    if (c.kind !== "folder") continue;
    const hit = findFolder(c, id);
    if (hit) return hit;
  }
  return null;
}

/**
 * The menu of a shop whose folder is `folder`: up to MENU_MAX items, the folder's biggest files first (ties by path), each named by a
 * seeded pick from what the trade sells, no name twice while names last.
 */
export function shopMenu(shop: { id: string; kind: ShopKind; trade: Trade; label: string }, folder: FolderNode | null): Menu {
  const title = shopTitle(shop.kind, shop.trade);
  const files = folder ? filesUnder(folder).sort((a, b) => b.bytes - a.bytes || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)).slice(0, MENU_MAX) : [];
  const names = namesFor(shop.kind, shop.trade);
  const used = new Set<number>();
  const items = files.map((f) => {
    let k = hash32(`menu:${f.id}`) % names.length;
    for (let tries = 0; used.has(k) && tries < names.length; tries++) k = (k + 1) % names.length;
    used.add(k);
    return { id: f.id, name: names[k], fileId: f.id, file: f.name, path: f.path, bytes: f.bytes, price: itemPrice(f.bytes, shop.kind) };
  });
  const hello = ["Hello there!", "Good day!", "Welcome!", "Morning, courier!", "Have a look!"][hash32(`hello:${shop.id}`) % 5];
  return { greeting: `${hello} Fresh from ${shop.label}.`, title, items };
}
