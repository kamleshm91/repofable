import type { Goods } from "../goods";
import type { MenuItem } from "../shopMenu";
import type { Shop } from "../shops";

/*
 * The courier's shopping (D-121): the town's shops, the one whose menu is open, and the bag of what has been taken. Plain module state,
 * written outside React's render like `orchard` and `watering`; the open menu's id is mirrored in the store (`walk.shop`) so the menu
 * panel renders.
 */

export interface BagItem {
  name: string;
  file: string;
  fileId: string;
  shop: string;
  goods: Goods;
}

export const shopping = {
  /** Every shop of the town, set by the walk scene. */
  shops: [] as Shop[],
  /** What the courier has taken this session, latest last. */
  bag: [] as BagItem[],
  /** Bumped when the bag changes, so the HUD can follow it. */
  version: 0,
};

/** How close to a shop's front the courier must be to be served. */
export const SHOP_REACH_FACTOR = 1.7;

/** The courier takes an item: into the bag, and into the courier's hands (the latest one is held). */
export function takeItem(shop: Shop, item: MenuItem): BagItem {
  const got: BagItem = { name: item.name, file: item.file, fileId: item.fileId, shop: shop.label, goods: shop.goods };
  shopping.bag.push(got);
  shopping.version++;
  return got;
}

/** What the courier is holding: the latest item taken, if any. */
export const holding = (): BagItem | null => shopping.bag[shopping.bag.length - 1] ?? null;
