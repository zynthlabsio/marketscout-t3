// Shared types for MarketScout-T3.

/** One holding line in a user's private watchlist. Amount is optional:
 *  a watchlist can be symbols-only. Amounts never leave the user's T3 tenant. */
export interface Holding {
  symbol: string;
  amount?: number;
}

/** The private payload stored in the user's own T3 tenant map. */
export interface Watchlist {
  symbols: string[];
  holdings: Holding[];
  updatedAt: string; // ISO timestamp of last write
}

/** CMC-shaped asset (subset of the listings/quotes payload we consume). */
export interface CmcAsset {
  id?: number;
  name?: string;
  symbol?: string;
  cmc_rank?: number;
  tags?: string[];
  quote?: {
    USD?: Record<string, number | null | undefined>;
    [currency: string]: Record<string, number | null | undefined> | undefined;
  };
  [key: string]: unknown;
}

export interface CmcGlobalMetrics {
  btc_dominance?: number;
  eth_dominance?: number;
  btc_dominance_24h_percentage_change?: number;
  active_cryptocurrencies?: number;
  quote?: {
    USD?: Record<string, number | null | undefined>;
    [currency: string]: Record<string, number | null | undefined> | undefined;
  };
  [key: string]: unknown;
}

/** One recorded usage event — the raw material of the traction dashboard.
 *  Contains a DID and counters only. Never a key, never watchlist contents. */
export interface UsageEvent {
  ts: string; // ISO timestamp
  did: string; // did:t3n of the user who ran the tool
  source: "real" | "mock";
  action: "brief" | "watchlist-get" | "watchlist-set" | "whoami";
  /** T3 operations performed in this run (auth + map reads/writes + usage reads). */
  t3Ops: number;
  /** Credits consumed, as reported by the T3 platform (real mode: getUsage
   *  delta; mock mode: simulated per-op cost — see t3-mock.ts). */
  creditsUsed: number;
}

export interface UsageSummary {
  uniqueDids: number;
  totalEvents: number;
  totalT3Ops: number;
  totalCreditsUsed: number;
  firstSeen: string | null;
  lastSeen: string | null;
  perDid: Array<{
    did: string;
    events: number;
    t3Ops: number;
    creditsUsed: number;
    firstSeen: string;
    lastSeen: string;
  }>;
}
