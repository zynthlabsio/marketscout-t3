// The T3 boundary for MarketScout.
//
// Everything Terminal-3-specific sits behind this one interface, shaped
// exactly like the official quickstart (docs.terminal3.io/developers/adk/
// get-started/quickstart): build a T3nClient, handshake(), authenticate()
// -> a did:t3n. On top of that session we use:
//   * TenantClient.maps (entryGet/entrySet) — the user's private data store,
//     rooted at their own tenant DID, so watchlist data never leaves T3 rails;
//   * T3nClient.getUsage()/getBalance() — the platform's own credit ledger,
//     which is what the Build+Scale grant counts as traction.
//
// Two implementations:
//   * t3-real.ts — the real SDK (@terminal3/t3n-sdk v5.45.0). Needs a key.
//   * t3-mock.ts — an offline stand-in implementing the SAME interface, so the
//     whole app and its tests run with no key and no network.

/** Key/value store scoped to one user's tenant (their private T3 map). */
export interface T3Store {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

/** Snapshot of the platform credit ledger for the connected DID. */
export interface T3UsageSnapshot {
  /** Spendable balance, in whole credits (tokens). */
  balanceCredits: number;
  /** Credits consumed since the previous snapshot was taken by this session. */
  creditsUsedSinceLastSnapshot: number;
}

export interface T3Session {
  /** The connected identity, e.g. "did:t3n:…". */
  readonly did: string;
  /** "real" when backed by the live T3 network, "mock" for offline runs. */
  readonly source: "real" | "mock";
  /** The user's private store (watchlist lives here). */
  readonly store: T3Store;
  /** Number of T3 operations this session has performed so far
   *  (auth + store reads/writes + usage reads). */
  readonly opsPerformed: number;
  /** Read the platform credit ledger and report the delta since last read. */
  usageSnapshot(): Promise<T3UsageSnapshot>;
}

export interface T3ConnectOptions {
  /** Developer/user API key. Read from env T3N_API_KEY by callers;
   *  never hardcoded, never logged. */
  apiKey: string;
  /** SDK environment names in @terminal3/t3n-sdk v5.45.0. */
  environment?: "sandbox" | "testnet" | "production";
}

/** Map tail (per-tenant namespace) and entry key for the watchlist payload. */
export const WATCHLIST_MAP_TAIL = "marketscout";
export const WATCHLIST_ENTRY_KEY = "watchlist.json";
