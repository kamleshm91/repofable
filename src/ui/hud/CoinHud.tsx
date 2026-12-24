"use client";

import { useEffect, useState } from "react";
import type { FruitKind } from "@/world/fruit";
import { purse, type News } from "@/world/walk/wallet";

const FRUIT_ICON: Record<FruitKind, string> = { apple: "🍎", mango: "🥭", orange: "🍊", pear: "🍐", banana: "🍌", coconut: "🥥" };
/** How long a line of news stays up (ms). */
const NEWS_MS = 3500;

/**
 * The courier's purse (D-122), under the location chip: coins, the fruit in the basket, and the last earnings and payments as they
 * happen ("+4 Tip from app.py", "-12 Paid docs"). Polls the wallet's version a few times a second (it changes outside React).
 */
export function CoinHud({ top, left }: { top: number; left: number }) {
  const [, setSeen] = useState(-1);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => {
      setSeen((v) => (v === purse.version ? v : purse.version));
      setNow(Date.now());
    }, 200);
    return () => clearInterval(id);
  }, []);
  const w = purse.wallet;
  const fruit = (Object.keys(w.fruit) as FruitKind[]).filter((k) => (w.fruit[k] ?? 0) > 0);
  const news = purse.news.filter((n: News) => now - n.at < NEWS_MS && n.text);
  return (
    <div data-hud="purse" style={{ top, left }} className="pointer-events-none absolute z-20 flex flex-col items-start gap-1.5">
      <div className="flex h-8 items-center gap-2 rounded-full bg-white/85 px-3 text-sm font-bold text-amber-900 shadow backdrop-blur">
        <span data-testid="purse-coins" title="Coins">
          🪙 {w.coins}
        </span>
        {fruit.map((k) => (
          <span key={k} className="text-xs font-semibold text-slate-700" title={k}>
            {FRUIT_ICON[k]} {w.fruit[k]}
          </span>
        ))}
      </div>
      {news.map((n) => (
        <div key={n.at + n.text} className={`rounded-full px-3 py-1 text-xs font-semibold shadow ${n.coins > 0 ? "bg-emerald-600 text-white" : n.coins < 0 ? "bg-rose-600 text-white" : "bg-slate-900/80 text-white"}`}>
          {n.coins > 0 ? `+${n.coins} 🪙 ` : n.coins < 0 ? `${n.coins} 🪙 ` : ""}
          {n.text}
        </div>
      ))}
    </div>
  );
}
