import type { Trade } from "./marketPlan";

/*
 * Goods (D-121): what a shop hands over, as a customer carries it away. Every stall, street kiosk and cart has a trade, and the trade
 * says how its goods are carried: fruit, remedies and cloth in a paper bag, bread as a loaf, books as a book, pottery as a jug,
 * flowers as a bouquet, ice cream as a cone. The colour is the shop's own (its awning or cart), so a bag shows where it came from.
 */

export type CarryKind = "bag" | "loaf" | "book" | "jug" | "bouquet" | "cone";
export const CARRY_KINDS: readonly CarryKind[] = ["bag", "loaf", "book", "jug", "bouquet", "cone"];

export interface Goods {
  carry: CarryKind;
  /** Tint of the bag, cover, glaze, wrapping or scoop. */
  color: string;
}

/** What kind of shop it is: a market stall, or one of the street vendors' stands (D-087). */
export type ShopKind = "stall" | "kiosk" | "icecream" | "flowercart";

const BY_TRADE: Record<Trade, CarryKind> = {
  fruit: "bag",
  bakery: "loaf",
  books: "book",
  remedies: "bag",
  flowers: "bouquet",
  pottery: "jug",
  cloth: "bag",
};

/** How a shop's goods are carried away. */
export function goodsOf(kind: ShopKind, trade: Trade, color: string): Goods {
  if (kind === "icecream") return { carry: "cone", color };
  if (kind === "flowercart") return { carry: "bouquet", color };
  return { carry: BY_TRADE[trade], color };
}
