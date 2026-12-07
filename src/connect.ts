// Session factory: pick the real T3 session or the offline mock.
//
// Real mode requires T3N_API_KEY in the environment (claimed at
// https://www.terminal3.io/claim-page). Offline mode (--offline) uses the
// mock with a local identity string; the mock DID is derived from that
// string and is NOT the DID the real network will issue for a real key.

import type { T3Session } from "./t3.js";
import { connectReal } from "./t3-real.js";
import { connectMock } from "./t3-mock.js";

export interface ConnectAppOptions {
  /** Force the offline mock even if a key is present. */
  offline?: boolean;
  /** Identity string for mock mode (defaults to "demo-user"). */
  as?: string;
  environment?: "sandbox" | "testnet" | "production";
}

export async function connectApp(opts: ConnectAppOptions = {}): Promise<T3Session> {
  if (opts.offline) {
    return connectMock({ apiKey: opts.as ?? "demo-user" });
  }
  const apiKey = process.env.T3N_API_KEY;
  if (!apiKey) {
    throw new Error(
      "T3N_API_KEY is not set. Either export it (claim a key at " +
        "https://www.terminal3.io/claim-page) or run with --offline.",
    );
  }
  return connectReal({ apiKey, environment: opts.environment });
}
