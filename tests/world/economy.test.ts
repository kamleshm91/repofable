import { describe, expect, it } from "vitest";
import { FRUIT_PRICE, SALE_EVERY, START_COINS, TIP_COOLDOWN, callAt, fruitOffer, houseTip, itemPrice, newWallet, parcelFee, payFor, sellFruit, tillAt } from "@/world/economy";
import { findFolder, shopMenu } from "@/world/shopMenu";
import { layoutRepo } from "@/lib/layout";
import { planShops } from "@/world/shops";
import { nextParcels, openWallet, purse } from "@/world/walk/wallet";
import { mediumRepo } from "../fixtures/repos";

// D-122: coins go round. Houses pay the courier, the courier pays the shops, the shops buy the courier's fruit, customers fill the tills.
describe("economy", () => {
  it("tips, fees and prices grow with the file's size, within their bounds", () => {
    expect(houseTip(10)).toBe(1);
    expect(houseTip(4096)).toBeGreaterThan(houseTip(512));
    expect(houseTip(10_000_000)).toBe(8);
    expect(parcelFee(100)).toBeGreaterThan(houseTip(10_000_000));
    expect(itemPrice(30_000, "kiosk")).toBeGreaterThan(itemPrice(400, "kiosk"));
    expect(itemPrice(30_000, "icecream")).toBeLessThan(itemPrice(30_000, "kiosk"));
    for (const b of [0, 100, 1e4, 1e9]) {
      expect(itemPrice(b, "stall")).toBeGreaterThanOrEqual(1);
      expect(itemPrice(b, "stall")).toBeLessThanOrEqual(25);
    }
  });

  it("a house tips once in a while; a parcel is always paid for", () => {
    const w = newWallet();
    expect(w.coins).toBe(START_COINS);
    expect(callAt(w, "a.py", 2048, 0, false)).toEqual({ coins: houseTip(2048), why: "tip" });
    expect(callAt(w, "a.py", 2048, 10, false)).toBeNull();
    expect(callAt(w, "a.py", 2048, 20, true)).toEqual({ coins: parcelFee(2048), why: "parcel" });
    expect(callAt(w, "a.py", 2048, 20 + TIP_COOLDOWN + 1, false)?.why).toBe("tip");
    expect(w.coins).toBe(START_COINS + 2 * houseTip(2048) + parcelFee(2048));
  });

  it("paying moves coins from the courier to the shop's till, never below zero", () => {
    const w = newWallet();
    expect(payFor(w, "s", w.coins + 1, 30, 0)).toBe(false);
    expect(w.coins).toBe(START_COINS);
    expect(payFor(w, "s", 4, 30, 0)).toBe(true);
    expect(w.coins).toBe(START_COINS - 4);
    expect(tillAt(w, "s", 30, 0)).toBe(34);
  });

  it("a shop buys fruit only with what is in its till, and customers fill the till over time, up to a limit", () => {
    const w = newWallet();
    w.fruit.banana = 10;
    const grocer = { id: "g", trade: "fruit" as const };
    // A float of 20: three bunches at 6.
    expect(sellFruit(w, grocer, "banana", 10, 20, 0)).toBe(3);
    expect(w.fruit.banana).toBe(7);
    expect(w.coins).toBe(START_COINS + 3 * FRUIT_PRICE.banana);
    expect(sellFruit(w, grocer, "banana", 10, 20, 1)).toBe(0);
    // Customers buy: the till grows by a sale every SALE_EVERY seconds, never past three floats.
    expect(tillAt(w, "g", 20, SALE_EVERY * 10)).toBeGreaterThan(2);
    expect(tillAt(w, "g", 20, 1e6)).toBe(60);
    expect(fruitOffer("banana", { trade: "books" })).toBe(3);
    expect(fruitOffer("apple", { trade: "books" })).toBe(1);
  });

  it("menus carry prices from their files, and the next parcels tour the town in a fixed order", () => {
    const repo = mediumRepo();
    const layout = layoutRepo(repo);
    const shop = planShops(layout, 3000)[0];
    const menu = shopMenu(shop, findFolder(repo.root, shop.folderId));
    for (const i of menu.items) expect(i.price).toBe(itemPrice(i.bytes, shop.kind));
    openWallet("test-repo", layout.lots.map((l) => l.fileId));
    const a = nextParcels();
    const b = nextParcels();
    expect(a).toHaveLength(3);
    expect(b.some((f) => a.includes(f))).toBe(false);
    openWallet("test-repo-2", layout.lots.map((l) => l.fileId));
    expect(nextParcels()).toEqual(a);
    expect(purse.wallet.coins).toBe(START_COINS);
  });
});
