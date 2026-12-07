// CoinMarketCap transport — the market-data side of MarketScout.
//
// Two implementations behind one interface:
//   * FixtureCmcTransport — bundled demo fixtures (recorded CMC payloads),
//     fully offline. This is the default for development and tests.
//   * HttpCmcTransport — the live CMC Pro API; needs CMC_API_KEY.
//     Same endpoints and credit profile as the original MarketScout:
//     key/info (free) + listings + global-metrics + quotes + info ≈ 5 credits.

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { CmcAsset, CmcGlobalMetrics } from "./types.js";

export interface CmcKeyInfo {
  planName: string;
  creditsLeftMonth: number;
  creditsUsedMonth: number;
}

export interface CmcTransport {
  readonly source: "fixture" | "live";
  keyInfo(): Promise<CmcKeyInfo>;
  listings(limit: number): Promise<CmcAsset[]>;
  globalMetrics(): Promise<CmcGlobalMetrics>;
  quotes(symbols: string[]): Promise<Record<string, CmcAsset>>;
  info(symbols: string[]): Promise<Record<string, { tags?: string[] }>>;
}

const FIXTURE_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");

async function readFixture<T>(name: string): Promise<T> {
  const raw = await readFile(join(FIXTURE_DIR, name), "utf8");
  return (JSON.parse(raw) as { data: T }).data;
}

export class FixtureCmcTransport implements CmcTransport {
  readonly source = "fixture" as const;

  async keyInfo(): Promise<CmcKeyInfo> {
    const data = await readFixture<{
      plan: { plan_name: string };
      usage: { current_month: { credits_left: number; credits_used: number } };
    }>("fixture_key_info.json");
    return {
      planName: data.plan.plan_name,
      creditsLeftMonth: data.usage.current_month.credits_left,
      creditsUsedMonth: data.usage.current_month.credits_used,
    };
  }

  async listings(limit: number): Promise<CmcAsset[]> {
    const data = await readFixture<CmcAsset[]>("fixture_listings.json");
    return data.slice(0, limit);
  }

  async globalMetrics(): Promise<CmcGlobalMetrics> {
    return readFixture<CmcGlobalMetrics>("fixture_global_metrics.json");
  }

  async quotes(symbols: string[]): Promise<Record<string, CmcAsset>> {
    const data = await readFixture<Record<string, CmcAsset>>("fixture_quotes.json");
    const out: Record<string, CmcAsset> = {};
    for (const s of symbols) if (data[s]) out[s] = data[s];
    return out;
  }

  async info(symbols: string[]): Promise<Record<string, { tags?: string[] }>> {
    const data = await readFixture<Record<string, { tags?: string[] }>>("fixture_info.json");
    const out: Record<string, { tags?: string[] }> = {};
    for (const s of symbols) if (data[s]) out[s] = data[s];
    return out;
  }
}

const CMC_BASE = "https://pro-api.coinmarketcap.com";

export class HttpCmcTransport implements CmcTransport {
  readonly source = "live" as const;
  #apiKey: string;

  constructor(apiKey: string) {
    if (!apiKey) throw new Error("CMC_API_KEY is not set.");
    this.#apiKey = apiKey;
  }

  async #get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    const url = new URL(CMC_BASE + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await fetch(url, {
      headers: { "X-CMC_PRO_API_KEY": this.#apiKey, Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`CMC API ${path} -> HTTP ${res.status}`);
    const body = (await res.json()) as { data: T };
    return body.data;
  }

  async keyInfo(): Promise<CmcKeyInfo> {
    const data = await this.#get<{
      plan: { plan_name: string };
      usage: { current_month: { credits_left: number; credits_used: number } };
    }>("/v1/key/info");
    return {
      planName: data.plan.plan_name,
      creditsLeftMonth: data.usage.current_month.credits_left,
      creditsUsedMonth: data.usage.current_month.credits_used,
    };
  }

  async listings(limit: number): Promise<CmcAsset[]> {
    return this.#get<CmcAsset[]>("/v1/cryptocurrency/listings/latest", {
      start: "1",
      limit: String(limit),
      convert: "USD",
    });
  }

  async globalMetrics(): Promise<CmcGlobalMetrics> {
    return this.#get<CmcGlobalMetrics>("/v1/global-metrics/quotes/latest", {
      convert: "USD",
    });
  }

  async quotes(symbols: string[]): Promise<Record<string, CmcAsset>> {
    return this.#get<Record<string, CmcAsset>>("/v2/cryptocurrency/quotes/latest", {
      symbol: symbols.join(","),
      convert: "USD",
    });
  }

  async info(symbols: string[]): Promise<Record<string, { tags?: string[] }>> {
    return this.#get<Record<string, { tags?: string[] }>>("/v2/cryptocurrency/info", {
      symbol: symbols.join(","),
    });
  }
}

/** Default transport: live when CMC_API_KEY is set (and --offline not given),
 *  fixtures otherwise. */
export function defaultCmcTransport(offline: boolean): CmcTransport {
  const key = process.env.CMC_API_KEY;
  if (!offline && key) return new HttpCmcTransport(key);
  return new FixtureCmcTransport();
}
