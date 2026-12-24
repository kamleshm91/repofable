"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useWorldStore } from "@/store/world";
import type { RepoModel } from "@/types";
import type { CarryKind } from "@/world/goods";
import { findFolder, shopMenu, type MenuItem } from "@/world/shopMenu";
import { fruitOffer, payFor, sellFruit, tillAt, tillFloat } from "@/world/economy";
import { FRUIT_NAME, orchard, type FruitKind } from "@/world/fruit";
import { shopping, takeItem } from "@/world/walk/shopping";
import { playCoin } from "@/world/walk/sound";
import { told, wallet } from "@/world/walk/wallet";
import { reading } from "@/world/walk/state";
import { formatBytes } from "@/world/townIndex";

const ICON: Record<CarryKind, string> = { bag: "🛍️", loaf: "🥖", book: "📕", jug: "🏺", bouquet: "💐", cone: "🍦" };
const FRUIT_ICON: Record<FruitKind, string> = { apple: "🍎", mango: "🥭", orange: "🍊", pear: "🍐", banana: "🍌", coconut: "🥥" };
const FRUIT_PLURAL: Record<FruitKind, string> = { apple: "Apples", mango: "Mangoes", orange: "Oranges", pear: "Pears", banana: "Banana bunches", coconut: "Coconuts" };

/** Hands the mouse back to the game where the browser allows it (as the book does when it closes). */
function recapture() {
  const canvas = document.querySelector("canvas");
  if (!canvas?.requestPointerLock) return;
  try {
    void Promise.resolve(canvas.requestPointerLock()).catch(() => undefined);
  } catch {
    // Refused (no user gesture): the next click on the scene captures it.
  }
}

/**
 * A shop's counter (D-121, coins D-122), open while the courier stands at it. Buy: the shelf, built from the shop's folder (`shopMenu`),
 * one item per file with its price from the file's size; Add puts it in the cart (or the number keys), Pay (Enter) pays for the cart from
 * the courier's coins into the shop's till, and the goods go into the courier's bag and hands. Sell: the courier's fruit, at what this
 * shop offers, paid out of its till while the till lasts. Each item names its file, which opens as a book. Esc or F closes.
 */
export function ShopMenu({ repo }: { repo: RepoModel }) {
  const id = useWorldStore((s) => s.walk.shop);
  if (!id) return null;
  return <Panel key={id} repo={repo} id={id} />;
}

const coin = (n: number) => `🪙 ${n}`;

function Panel({ repo, id }: { repo: RepoModel; id: string }) {
  const setWalk = useWorldStore((s) => s.setWalk);
  const focusOn = useWorldStore((s) => s.focusOn);
  const shop = useMemo(() => shopping.shops.find((s) => s.id === id) ?? null, [id]);
  const menu = useMemo(() => (shop ? shopMenu(shop, findFolder(repo.root, shop.folderId)) : null), [shop, repo]);
  const float = useMemo(() => tillFloat(menu?.items.reduce((n, i) => n + i.price, 0) ?? 0), [menu]);
  const [tab, setTab] = useState<"buy" | "sell">("buy");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [said, setSaid] = useState<string | null>(null);
  // Re-rendered whenever the wallet changes.
  const [, setTick] = useState(0);
  const refresh = () => setTick((n) => n + 1);
  const hadMouse = useRef(false);

  const w = wallet();
  const till = shop ? tillAt(w, shop.id, float, orchard.now) : 0;
  const lines = (menu?.items ?? []).filter((i) => cart[i.id]);
  const total = lines.reduce((n, i) => n + i.price * cart[i.id], 0);
  const count = lines.reduce((n, i) => n + cart[i.id], 0);
  const fruit = (Object.keys(w.fruit) as FruitKind[]).filter((k) => (w.fruit[k] ?? 0) > 0);

  const close = () => {
    setWalk({ shop: null });
    if (hadMouse.current) recapture();
  };
  // The file an item is made from opens as a book (D-109); the menu closes first, as the book takes the whole screen.
  const read = (item: MenuItem) => {
    setWalk({ shop: null });
    focusOn({ kind: "room", id: `${item.fileId}#open`, fileId: item.fileId });
  };
  const add = (item: MenuItem, d: number) => setCart((c) => ({ ...c, [item.id]: Math.max(0, (c[item.id] ?? 0) + d) }));
  const pay = () => {
    if (!shop || count === 0) return;
    if (total > w.coins) {
      setSaid(`That comes to ${total} coins, and you have ${w.coins}. Maybe leave something out?`);
      return;
    }
    if (!payFor(w, shop.id, total, float, orchard.now)) return;
    for (const i of lines) for (let k = 0; k < cart[i.id]; k++) takeItem(shop, i);
    told(-total, `Paid ${shop.label}`);
    playCoin(total >= 15);
    setCart({});
    setSaid(`Thank you! That's ${total} coin${total === 1 ? "" : "s"}. Enjoy!`);
    refresh();
  };
  const sell = (kind: FruitKind, n: number) => {
    if (!shop) return;
    const got = sellFruit(w, shop, kind, n, float, orchard.now);
    if (got === 0) {
      setSaid((w.fruit[kind] ?? 0) > 0 ? "The till's nearly empty, sorry. Come back after a few more customers." : "You've none of those left.");
      return;
    }
    const coins = got * fruitOffer(kind, shop);
    told(coins, `Sold ${got} ${got === 1 ? FRUIT_NAME[kind].replace(/^(an?|the) /, "") : FRUIT_PLURAL[kind].toLowerCase()}`);
    playCoin(coins >= 10);
    setSaid(shop.trade === "fruit" ? `Lovely fruit! Here's ${coins} coins.` : `Not really my trade, but here's ${coins} coins for them.`);
    refresh();
  };

  // While the menu is open the courier stands still and the keyboard and mouse belong to it (like an open book).
  useEffect(() => {
    reading.open = true;
    hadMouse.current = !!document.pointerLockElement;
    if (document.pointerLockElement) document.exitPointerLock();
    return () => {
      reading.open = false;
    };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // The menu has the keyboard: Esc closes it here and goes no further (it would open the pause menu too).
      e.stopImmediatePropagation();
      if (e.code === "Escape" || e.code === "KeyF") {
        e.preventDefault();
        close();
        return;
      }
      if (e.code === "Tab") {
        e.preventDefault();
        setTab((t) => (t === "buy" ? "sell" : "buy"));
        return;
      }
      if (e.code === "Enter" && tab === "buy") {
        e.preventDefault();
        pay();
        return;
      }
      const n = /^Digit([1-9])$/.exec(e.code)?.[1];
      if (!n) return;
      if (tab === "buy") {
        const item = menu?.items[Number(n) - 1];
        if (item) add(item, 1);
      } else {
        const kind = fruit[Number(n) - 1];
        if (kind) sell(kind, 1);
      }
    };
    window.addEventListener("keydown", key, { capture: true });
    return () => window.removeEventListener("keydown", key, { capture: true });
  });

  if (!shop || !menu) return null;
  const tabClass = (on: boolean) => `rounded-full px-3 py-1 text-sm font-semibold ${on ? "bg-slate-900 text-white" : "bg-white text-slate-700 shadow-sm"}`;
  return (
    <div role="dialog" aria-modal="true" aria-label={`${shop.label} ${menu.title}`} data-testid="shop-menu" data-hud="shop" className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/30 p-3 sm:items-center">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border-4 bg-[#fbf5e6] shadow-2xl" style={{ borderColor: shop.color }}>
        {/* The awning: the shop's colour in stripes. */}
        <div className="h-5 w-full" style={{ background: `repeating-linear-gradient(90deg, ${shop.color} 0 22px, #ffffff 22px 44px)` }} />
        <div className="px-5 pb-4 pt-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-widest text-amber-700">{menu.title}</div>
              <h2 className="text-xl font-bold text-slate-900">{shop.label}</h2>
            </div>
            <div className="flex items-center gap-2">
              <span data-testid="shop-coins" className="rounded-full bg-amber-100 px-2.5 py-1 text-sm font-bold text-amber-900" title="Your coins">
                {coin(w.coins)}
              </span>
              <button type="button" onClick={close} aria-label="Close the menu" className="rounded-full bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white">
                Esc
              </button>
            </div>
          </div>
          <p className="mt-2 rounded-xl bg-white px-3 py-2 text-sm italic text-slate-700 shadow-inner">“{said ?? menu.greeting}”</p>
          <div className="mt-3 flex items-center gap-2">
            <button type="button" onClick={() => setTab("buy")} className={tabClass(tab === "buy")}>
              Buy
            </button>
            <button type="button" onClick={() => setTab("sell")} className={tabClass(tab === "sell")}>
              Sell fruit{fruit.length ? ` (${fruit.reduce((n, k) => n + (w.fruit[k] ?? 0), 0)})` : ""}
            </button>
            <span className="ml-auto text-xs text-slate-500" title="The shop's till: what it can pay out for fruit">
              Till {coin(till)}
            </span>
          </div>
          {tab === "buy" ? (
            menu.items.length === 0 ? (
              <p className="mt-3 text-sm text-slate-600">The shelf is empty today.</p>
            ) : (
              <>
                <ul className="mt-2 max-h-[40vh] space-y-1.5 overflow-y-auto pr-1">
                  {menu.items.map((item, i) => {
                    const n = cart[item.id] ?? 0;
                    return (
                      <li key={item.id} className="flex items-center gap-3 rounded-xl bg-white px-3 py-2 shadow-sm">
                        <span className="text-xl" aria-hidden>
                          {ICON[shop.goods.carry]}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-slate-900">{item.name}</div>
                          <button type="button" onClick={() => read(item)} className="truncate text-xs text-emerald-800 underline decoration-dotted" title={`Read ${item.path}`}>
                            from {item.file} · {formatBytes(item.bytes)}
                          </button>
                        </div>
                        <span className="shrink-0 text-sm font-bold text-amber-800">{coin(item.price)}</span>
                        {n > 0 && (
                          <button type="button" onClick={() => add(item, -1)} aria-label={`One less ${item.name}`} className="h-7 w-7 shrink-0 rounded-full bg-slate-200 text-sm font-bold text-slate-800">
                            −
                          </button>
                        )}
                        <button type="button" onClick={() => add(item, 1)} className="shrink-0 rounded-full bg-amber-500 px-3 py-1 text-sm font-semibold text-white shadow hover:bg-amber-600">
                          <kbd className="mr-1 text-[10px] opacity-80">{i + 1}</kbd>
                          {n > 0 ? `In cart: ${n}` : "Add"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-3 flex items-center gap-3 rounded-xl bg-white px-3 py-2 shadow-sm">
                  <span aria-hidden className="text-xl">
                    🛒
                  </span>
                  <div className="flex-1 text-sm text-slate-700">
                    {count === 0 ? "Your cart is empty" : `${count} item${count === 1 ? "" : "s"} · ${coin(total)}`}
                    {count > 0 && total > w.coins && <div className="text-xs font-semibold text-rose-700">Not enough coins: {total - w.coins} short</div>}
                  </div>
                  <button type="button" data-testid="shop-pay" onClick={pay} disabled={count === 0 || total > w.coins} className="rounded-full bg-emerald-600 px-4 py-1.5 text-sm font-bold text-white shadow enabled:hover:bg-emerald-700 disabled:opacity-40">
                    Pay {coin(total)}
                  </button>
                </div>
              </>
            )
          ) : fruit.length === 0 ? (
            <p className="mt-3 rounded-xl bg-white px-3 py-3 text-sm text-slate-600 shadow-sm">You have no fruit to sell. Pick some from the fruit trees, banana plants and coconut palms.</p>
          ) : (
            <ul className="mt-2 max-h-[46vh] space-y-1.5 overflow-y-auto pr-1">
              {fruit.map((kind, i) => {
                const have = w.fruit[kind] ?? 0;
                const offer = fruitOffer(kind, shop);
                return (
                  <li key={kind} className="flex items-center gap-3 rounded-xl bg-white px-3 py-2 shadow-sm">
                    <span className="text-xl" aria-hidden>
                      {FRUIT_ICON[kind]}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-slate-900">
                        {FRUIT_PLURAL[kind]} × {have}
                      </div>
                      <div className="text-xs text-slate-500">{coin(offer)} each</div>
                    </div>
                    <button type="button" onClick={() => sell(kind, 1)} className="shrink-0 rounded-full bg-amber-500 px-3 py-1 text-sm font-semibold text-white shadow hover:bg-amber-600">
                      <kbd className="mr-1 text-[10px] opacity-80">{i + 1}</kbd>Sell 1
                    </button>
                    <button type="button" onClick={() => sell(kind, have)} className="shrink-0 rounded-full bg-emerald-600 px-3 py-1 text-sm font-semibold text-white shadow hover:bg-emerald-700">
                      All {coin(have * offer)}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-3 text-xs text-slate-500">
            In your bag: {shopping.bag.length} item{shopping.bag.length === 1 ? "" : "s"} · Tab switches Buy and Sell · Enter pays
          </div>
        </div>
      </div>
    </div>
  );
}
