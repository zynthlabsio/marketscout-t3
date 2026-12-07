// Watchlist persistence — the private payload at the heart of the product.
//
// The watchlist JSON lives in the user's own T3 tenant map (see t3.ts):
// it is written and read through the user's authenticated T3 session, under
// their own did:t3n. MarketScout servers never see it; the brief is computed
// wherever the user runs the tool.

import type { T3Session } from "./t3.js";
import { WATCHLIST_ENTRY_KEY } from "./t3.js";
import type { Watchlist } from "./types.js";

export const DEFAULT_WATCHLIST: Watchlist = {
  symbols: ["BTC", "ETH", "SOL"],
  holdings: [],
  updatedAt: new Date(0).toISOString(),
};

export async function loadWatchlist(session: T3Session): Promise<Watchlist> {
  const raw = await session.store.get(WATCHLIST_ENTRY_KEY);
  if (!raw) return { ...DEFAULT_WATCHLIST };
  try {
    const parsed = JSON.parse(raw) as Watchlist;
    return {
      symbols: Array.isArray(parsed.symbols) ? parsed.symbols.map(String) : [],
      holdings: Array.isArray(parsed.holdings) ? parsed.holdings : [],
      updatedAt: parsed.updatedAt ?? DEFAULT_WATCHLIST.updatedAt,
    };
  } catch {
    return { ...DEFAULT_WATCHLIST };
  }
}

export async function saveWatchlist(
  session: T3Session,
  watchlist: Watchlist,
): Promise<Watchlist> {
  const stamped: Watchlist = {
    symbols: [...new Set(watchlist.symbols.map((s) => s.toUpperCase()))],
    holdings: watchlist.holdings.map((h) => ({
      symbol: h.symbol.toUpperCase(),
      ...(h.amount !== undefined ? { amount: h.amount } : {}),
    })),
    updatedAt: new Date().toISOString(),
  };
  await session.store.set(WATCHLIST_ENTRY_KEY, JSON.stringify(stamped));
  return stamped;
}
