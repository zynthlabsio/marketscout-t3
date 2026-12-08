// Real T3 session — backed by @terminal3/t3n-sdk v5.45.0.
//
// The connect sequence mirrors the official quickstart verbatim
// (see ~/workspace/terminal3/spike/quickstart.ts):
//   setEnvironment -> loadWasmComponent -> eth_get_address(key)
//   -> new T3nClient({ trustAnchor, wasmComponent, handlers: { EthSign } })
//   -> handshake() -> authenticate(createEthAuthInput(address)) -> did:t3n
//
// Storage goes through TenantClient.maps (tenant management surface), rooted
// at the caller's own tenant DID. Credits come from T3nClient.getUsage() /
// getBalance() — the platform's own ledger, in base units
// (BASE_UNITS_PER_TOKEN base units = 1 credit).
//
// NOTE (pre-build): this file is exercised offline only up to the
// missing-key guard. The live handshake/map wiring is verified at live-run
// time, once a developer key exists (see README "Live run").

import {
  T3nClient,
  TenantClient,
  setEnvironment,
  loadWasmComponent,
  resolveTrustAnchor,
  eth_get_address,
  metamask_sign,
  createEthAuthInput,
  getNodeUrl,
  BASE_UNITS_PER_TOKEN,
} from "@terminal3/t3n-sdk";
import type { T3ConnectOptions, T3Session, T3UsageSnapshot } from "./t3.js";
import { WATCHLIST_MAP_TAIL } from "./t3.js";

class RealT3Session implements T3Session {
  readonly source = "real" as const;
  readonly did: string;
  #t3n: T3nClient;
  #tenant: TenantClient;
  #ops = 0;
  #mapReady = false;
  #lastBalanceBaseUnits: number | null = null;

  readonly store = {
    get: async (key: string): Promise<string | null> => {
      await this.#ensureMap();
      this.#ops += 1;
      return this.#tenant.maps.entryGet(WATCHLIST_MAP_TAIL, key);
    },
    set: async (key: string, value: string): Promise<void> => {
      await this.#ensureMap();
      this.#ops += 1;
      await this.#tenant.maps.entrySet(WATCHLIST_MAP_TAIL, key, value);
    },
  };

  constructor(t3n: T3nClient, tenant: TenantClient, did: string) {
    this.#t3n = t3n;
    this.#tenant = tenant;
    this.did = did;
    this.#ops = 2; // handshake + authenticate
  }

  get opsPerformed(): number {
    return this.#ops;
  }

  async #ensureMap(): Promise<void> {
    if (this.#mapReady) return;
    const status = await this.#tenant.maps.getStatus(WATCHLIST_MAP_TAIL);
    if (status === "absent") {
      // readers MUST be set explicitly: the runtime defaults an omitted
      // readers set to deny-all, which would make our own map unreadable.
      await this.#tenant.maps.create({
        tail: WATCHLIST_MAP_TAIL,
        visibility: "private",
        writers: "all",
        readers: "all",
      });
    }
    this.#mapReady = true;
  }

  async usageSnapshot(): Promise<T3UsageSnapshot> {
    this.#ops += 1;
    // Session credit consumption = balance decrease since the previous
    // snapshot (charges debit the balance; grants only ever increase it,
    // and are not counted as consumption).
    const balance = await this.#t3n.getBalance();
    const current = balance.available + balance.reserved;
    const delta =
      this.#lastBalanceBaseUnits === null
        ? 0
        : Math.max(0, this.#lastBalanceBaseUnits - current);
    this.#lastBalanceBaseUnits = current;
    return {
      balanceCredits: balance.available / BASE_UNITS_PER_TOKEN,
      creditsUsedSinceLastSnapshot: delta / BASE_UNITS_PER_TOKEN,
    };
  }
}

export async function connectReal(opts: T3ConnectOptions): Promise<T3Session> {
  if (!opts.apiKey) {
    throw new Error(
      "T3N_API_KEY is not set. Claim a developer key at " +
        "https://www.terminal3.io/claim-page and export T3N_API_KEY=<key>.",
    );
  }
  const environment = opts.environment ?? "testnet";
  setEnvironment(environment);

  const wasmComponent = await loadWasmComponent();
  const address = eth_get_address(opts.apiKey);

  const t3n = new T3nClient({
    trustAnchor: await resolveTrustAnchor(environment),
    wasmComponent,
    handlers: {
      EthSign: metamask_sign(address, undefined, opts.apiKey),
    },
  });

  await t3n.handshake();
  const did = await t3n.authenticate(createEthAuthInput(address));
  const tenantDid = did.value;

  const tenant = new TenantClient({
    t3n: t3n as never,
    baseUrl: getNodeUrl(), // node aktif dari setEnvironment() — wajib untuk maps/executeControl (pola spike register.ts)
    tenantDid,
  });

  return new RealT3Session(t3n, tenant, tenantDid);
}
