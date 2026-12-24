import type { FruitKind } from "./fruit";
import type { ShopKind } from "./goods";
import type { Trade } from "./marketPlan";

/*
 * The town's coins (D-122): a small economy the courier walks through. Money goes round:
 *
 *   houses -> courier   a delivered parcel is paid for, and a call at any house earns a tip (once in a while per house)
 *   courier -> shops    what the courier puts in a shop's cart is paid for at the counter, into the shop's till
 *   shops -> courier    a shop buys the courier's fruit, but only with what is in its till
 *   townsfolk -> shops  the customers who come and go (D-121) keep filling the tills, slowly, up to a limit
 *
 * Every amount comes from the repository: a house's tip and a parcel's fee from its file's size, an item's price from the size of the file
 * it is made from. Pure: the wallet is a plain object, and every rule here is a function of it, the repo's numbers and the clock.
 */

export interface Till {
  coins: number;
  /** Clock time the till was last brought up to date. */
  at: number;
}

export interface Wallet {
  coins: number;
  /** Fruit picked and not yet sold. */
  fruit: Partial<Record<FruitKind, number>>;
  /** House (file id) to the clock time of its last tip. */
  tips: Map<string, number>;
  /** Shop id to its till. */
  tills: Map<string, Till>;
}

/** Coins in the courier's pocket on the first day. */
export const START_COINS = 10;
/** Seconds before the same house tips again. */
export const TIP_COOLDOWN = 240;
/** Seconds between one customer's purchase and the next, filling a shop's till (D-121's comings and goings). */
export const SALE_EVERY = 12;

export const newWallet = (): Wallet => ({ coins: START_COINS, fruit: {}, tips: new Map(), tills: new Map() });

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** A house's tip for a call: 1 coin for a tiny file, growing with the file's size, up to 8. */
export function houseTip(bytes: number): number {
  return clamp(Math.round(1 + Math.log2(Math.max(bytes, 256) / 256)), 1, 8);
}

/** The fee for delivering a parcel to a house: a good deal more than a tip. */
export const parcelFee = (bytes: number): number => 12 + 2 * houseTip(bytes);

/** The price of a shop's item, from the size of the file it is made from; treats from a cart cost less. */
export function itemPrice(bytes: number, kind: ShopKind): number {
  const base = 2 + Math.log2(Math.max(bytes, 128) / 128) * 1.6;
  const k = kind === "icecream" ? 0.6 : kind === "flowercart" ? 0.8 : 1;
  return clamp(Math.round(base * k), 1, 25);
}

/** What a fruit fetches at a fruit stall or greengrocer; a bunch of bananas or a coconut is worth more than one apple. */
export const FRUIT_PRICE: Record<FruitKind, number> = { apple: 2, pear: 2, orange: 3, mango: 4, banana: 6, coconut: 7 };

/** What a shop pays for a fruit: the full price where fruit is the trade, half (at least a coin) anywhere else. */
export function fruitOffer(kind: FruitKind, shop: { trade: Trade }): number {
  return shop.trade === "fruit" ? FRUIT_PRICE[kind] : Math.max(1, Math.floor(FRUIT_PRICE[kind] / 2));
}

/** A shop's till when the courier first comes by: a float in proportion to what is on its shelf. */
export const tillFloat = (shelfValue: number): number => 20 + Math.round(shelfValue / 2);

/** A shop's till at time t: its float the first time, then topped up by its customers, one sale every SALE_EVERY, up to three floats. */
export function tillAt(w: Wallet, shopId: string, float: number, t: number): number {
  const till = w.tills.get(shopId);
  if (!till) {
    w.tills.set(shopId, { coins: float, at: t });
    return float;
  }
  const sales = Math.floor(Math.max(0, t - till.at) / SALE_EVERY);
  if (sales > 0) {
    const avg = Math.max(1, Math.round(float / 10));
    till.coins = Math.min(float * 3, till.coins + sales * avg);
    till.at += sales * SALE_EVERY;
  }
  return till.coins;
}

/** A call at a house's door: the coins it pays (a parcel's fee if one was for it, else a tip unless it tipped lately), or 0. */
export function callAt(w: Wallet, fileId: string, bytes: number, t: number, parcel: boolean): { coins: number; why: "parcel" | "tip" } | null {
  const last = w.tips.get(fileId);
  if (parcel) {
    const coins = parcelFee(bytes);
    w.coins += coins;
    w.tips.set(fileId, t);
    return { coins, why: "parcel" };
  }
  if (last !== undefined && t - last < TIP_COOLDOWN) return null;
  const coins = houseTip(bytes);
  w.coins += coins;
  w.tips.set(fileId, t);
  return { coins, why: "tip" };
}

/** Pays for a cart at a shop: the coins go into its till. False, and nothing changes, when the courier cannot afford it. */
export function payFor(w: Wallet, shopId: string, total: number, float: number, t: number): boolean {
  if (total <= 0 || total > w.coins) return false;
  tillAt(w, shopId, float, t);
  w.coins -= total;
  w.tills.get(shopId)!.coins += total;
  return true;
}

/** Sells up to n of a fruit to a shop at its offer, as many as the courier has and its till can pay for; returns how many it bought. */
export function sellFruit(w: Wallet, shop: { id: string; trade: Trade }, kind: FruitKind, n: number, float: number, t: number): number {
  const price = fruitOffer(kind, shop);
  const till = tillAt(w, shop.id, float, t);
  const k = Math.min(n, w.fruit[kind] ?? 0, Math.floor(till / price));
  if (k <= 0) return 0;
  w.fruit[kind] = (w.fruit[kind] ?? 0) - k;
  w.coins += k * price;
  w.tills.get(shop.id)!.coins -= k * price;
  return k;
}
