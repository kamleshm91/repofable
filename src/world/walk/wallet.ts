import { hash32 } from "@/lib/layout/random";
import type { FruitKind } from "../fruit";
import { START_COINS, newWallet, type Wallet } from "../economy";

/*
 * The courier's coins and fruit (D-122): one wallet per town, written outside React's render like `orchard` and `shopping`. It is kept in
 * the browser's storage per repository, so the coins earned in a town are still there next visit. `version` bumps on every change and
 * `news` keeps the last few earnings and payments, for the HUD.
 */

export interface News {
  /** Signed: +5 earned, -12 paid. */
  coins: number;
  text: string;
  /** Wall-clock ms, for fading. */
  at: number;
}

export const purse = {
  wallet: newWallet(),
  version: 0,
  news: [] as News[],
  /** File id to size in bytes, set by the walk scene (tips and fees are paid by size). */
  bytes: new Map<string, number>(),
  /** Houses in parcel order (a seeded shuffle of the town), and how many rounds of parcels have gone out. */
  houses: [] as string[],
  round: 0,
  /** The repository whose wallet this is (its storage key). */
  repo: "",
};

const KEY = (repo: string) => `repofable:wallet:${repo}`;

/** Loads the wallet saved for a repository, or a new one; the houses that will be sent parcels are the town's lots in a seeded order. */
export function openWallet(repo: string, lots: readonly string[]): void {
  purse.repo = repo;
  purse.wallet = newWallet();
  purse.news = [];
  purse.houses = [...lots].sort((a, b) => hash32(`parcel:${a}`) - hash32(`parcel:${b}`) || (a < b ? -1 : 1));
  purse.round = 0;
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY(repo)) : null;
    if (raw) {
      const saved = JSON.parse(raw) as { coins?: unknown; fruit?: unknown; round?: unknown };
      if (typeof saved.coins === "number" && Number.isFinite(saved.coins)) purse.wallet.coins = Math.max(0, Math.floor(saved.coins));
      if (saved.fruit && typeof saved.fruit === "object") purse.wallet.fruit = saved.fruit as Partial<Record<FruitKind, number>>;
      if (typeof saved.round === "number") purse.round = saved.round;
    }
  } catch {
    // Storage unavailable or corrupt: a fresh wallet.
    purse.wallet.coins = START_COINS;
  }
  purse.version++;
}

/** Records a change: bumps the version, keeps it in the news, and saves the wallet. */
export function told(coins: number, text: string): void {
  if (coins !== 0 || text) purse.news = [...purse.news.slice(-3), { coins, text, at: Date.now() }];
  purse.version++;
  try {
    if (purse.repo && typeof localStorage !== "undefined") localStorage.setItem(KEY(purse.repo), JSON.stringify({ coins: purse.wallet.coins, fruit: purse.wallet.fruit, round: purse.round }));
  } catch {
    // Storage full or blocked: the wallet still works for this visit.
  }
}

/** The next round of parcels, once the basket is empty: three houses further along the seeded order, so the courier tours the town. */
export function nextParcels(n = 3): string[] {
  if (purse.houses.length === 0) return [];
  purse.round++;
  const start = (purse.round * n) % purse.houses.length;
  return Array.from({ length: Math.min(n, purse.houses.length) }, (_, k) => purse.houses[(start + k) % purse.houses.length]);
}

/** The wallet itself, for the rules in `economy.ts`. */
export const wallet = (): Wallet => purse.wallet;
