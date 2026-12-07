// Offline T3 session — implements the exact T3Session interface from t3.ts
// with no key and no network, so the app and its tests run anywhere.
//
// Simulation choices (deliberately faithful to the real surface):
//   * The DID is derived deterministically from the API key
//     (sha256 -> did:t3n:<hex>), like the real eth-key-derived DID: the same
//     key always yields the same DID, different keys yield different DIDs.
//   * The store simulates the server-side tenant map: state is keyed by DID
//     and persisted to a local JSON file (default data/mock-network.json,
//     override with MS_MOCK_STATE), so — exactly like the real network —
//     data written by one process/session is visible to the next.
//   * Credits: sessions start at the sandbox grant the claim page issues
//     (20,000 credits, per the Terminal 3 docs). Simulated per-op costs:
//     entryGet = 1 credit, entrySet = 2 credits, balance reads = 0.
//     These are SIMULATION numbers for offline development — the live numbers
//     come from the platform ledger via the real session's getBalance().

import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { T3ConnectOptions, T3Session, T3UsageSnapshot } from "./t3.js";

export const MOCK_START_BALANCE_CREDITS = 20_000;
export const MOCK_COST_ENTRY_GET = 1;
export const MOCK_COST_ENTRY_SET = 2;

interface MockTenantState {
  entries: Record<string, string>;
  balanceCredits: number;
}

type MockNetworkState = Record<string, MockTenantState>;

function stateFilePath(): string {
  return (
    process.env.MS_MOCK_STATE ??
    join(dirname(fileURLToPath(import.meta.url)), "..", "data", "mock-network.json")
  );
}

function loadNetwork(): MockNetworkState {
  const path = stateFilePath();
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, "utf8")) as MockNetworkState;
  } catch {
    return {};
  }
}

function saveNetwork(network: MockNetworkState): void {
  const path = stateFilePath();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(network), "utf8");
}

export function mockDidForKey(apiKey: string): string {
  const hex = createHash("sha256").update(apiKey).digest("hex");
  return `did:t3n:${hex}`;
}

function tenantState(did: string): MockTenantState {
  const network = loadNetwork();
  let state = network[did];
  if (!state) {
    state = { entries: {}, balanceCredits: MOCK_START_BALANCE_CREDITS };
    network[did] = state;
    saveNetwork(network);
  }
  return state;
}

function mutate(did: string, fn: (state: MockTenantState) => void): void {
  const network = loadNetwork();
  const state = network[did] ?? {
    entries: {},
    balanceCredits: MOCK_START_BALANCE_CREDITS,
  };
  fn(state);
  network[did] = state;
  saveNetwork(network);
}

/** Test helper: wipe the simulated network (memory + state file). */
export function resetMockNetwork(): void {
  try {
    rmSync(stateFilePath());
  } catch {
    // already gone
  }
}

class MockT3Session implements T3Session {
  readonly source = "mock" as const;
  readonly did: string;
  #ops = 0;
  #lastBalance: number | null = null;

  readonly store = {
    get: async (key: string): Promise<string | null> => {
      this.#ops += 1;
      let value: string | null = null;
      mutate(this.did, (state) => {
        state.balanceCredits = Math.max(0, state.balanceCredits - MOCK_COST_ENTRY_GET);
        value = state.entries[key] ?? null;
      });
      return value;
    },
    set: async (key: string, value: string): Promise<void> => {
      this.#ops += 1;
      mutate(this.did, (state) => {
        state.balanceCredits = Math.max(0, state.balanceCredits - MOCK_COST_ENTRY_SET);
        state.entries[key] = value;
      });
    },
  };

  constructor(apiKey: string) {
    this.did = mockDidForKey(apiKey);
    tenantState(this.did); // admit the tenant (grant the sandbox credits) on first connect
    this.#ops = 2; // handshake + authenticate
  }

  get opsPerformed(): number {
    return this.#ops;
  }

  async usageSnapshot(): Promise<T3UsageSnapshot> {
    this.#ops += 1;
    const current = tenantState(this.did).balanceCredits;
    const delta =
      this.#lastBalance === null ? 0 : Math.max(0, this.#lastBalance - current);
    this.#lastBalance = current;
    return { balanceCredits: current, creditsUsedSinceLastSnapshot: delta };
  }
}

export async function connectMock(opts: T3ConnectOptions): Promise<T3Session> {
  if (!opts.apiKey) {
    throw new Error("An API key is required (mock mode accepts any non-empty string).");
  }
  return new MockT3Session(opts.apiKey);
}
