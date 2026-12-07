// Deterministic signal engine — TypeScript port of the original MarketScout
// signals.py. Pure functions over CMC payloads: no I/O, no randomness, so
// every number in a brief can be reproduced and unit-tested from a fixture.
//
// Signals: liquidity-floored top movers, volume surges cross-checked against
// price, a market regime label from global metrics, and per-asset risk flags.

import type { CmcAsset, CmcGlobalMetrics } from "./types.js";

export const STABLECOIN_SYMBOLS = new Set([
  "USDT", "USDC", "DAI", "TUSD", "FDUSD", "USDE", "PYUSD", "FRAX", "USDP",
  "GUSD", "BUSD", "LUSD", "CRVUSD", "USDJ", "EURS", "XAUT", "PAXG",
]);

export const DEFAULT_MIN_VOLUME_USD = 1_000_000;

export function quoteOf(asset: CmcAsset | CmcGlobalMetrics): Record<string, number> {
  const q = (asset.quote?.USD ?? {}) as Record<string, number | null | undefined>;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(q)) out[k] = typeof v === "number" ? v : 0;
  return out;
}

function num(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function isStablecoin(asset: CmcAsset): boolean {
  return STABLECOIN_SYMBOLS.has((asset.symbol ?? "").toUpperCase());
}

export interface MoverRow {
  symbol: string;
  name: string;
  rank: number;
  price: number;
  percentChange24h: number;
  percentChange7d: number;
  volume24h: number;
  marketCap: number;
}

export function topMovers(
  listings: CmcAsset[],
  n = 5,
  direction: "gainers" | "losers" = "gainers",
  minVolumeUsd = DEFAULT_MIN_VOLUME_USD,
  excludeStablecoins = true,
): MoverRow[] {
  const rows: MoverRow[] = [];
  for (const asset of listings) {
    if (excludeStablecoins && isStablecoin(asset)) continue;
    const q = quoteOf(asset);
    const vol = num(q.volume_24h);
    if (vol < minVolumeUsd) continue;
    rows.push({
      symbol: asset.symbol ?? "",
      name: asset.name ?? "",
      rank: num(asset.cmc_rank),
      price: num(q.price),
      percentChange24h: num(q.percent_change_24h),
      percentChange7d: num(q.percent_change_7d),
      volume24h: vol,
      marketCap: num(q.market_cap),
    });
  }
  rows.sort((a, b) =>
    direction === "gainers"
      ? b.percentChange24h - a.percentChange24h
      : a.percentChange24h - b.percentChange24h,
  );
  return rows
    .filter((r) => (direction === "gainers" ? r.percentChange24h > 0 : r.percentChange24h < 0))
    .slice(0, n);
}

export interface SurgeRow {
  symbol: string;
  name: string;
  rank: number;
  price: number;
  volume24h: number;
  volumeChange24h: number;
  percentChange24h: number;
  confirmed: boolean;
}

export function volumeSurges(
  listings: CmcAsset[],
  n = 5,
  minVolumeUsd = DEFAULT_MIN_VOLUME_USD,
  minVolumeChangePct = 50,
): SurgeRow[] {
  const rows: SurgeRow[] = [];
  for (const asset of listings) {
    if (isStablecoin(asset)) continue;
    const q = quoteOf(asset);
    const vol = num(q.volume_24h);
    const volChange = num(q.volume_change_24h);
    if (vol < minVolumeUsd || volChange < minVolumeChangePct) continue;
    rows.push({
      symbol: asset.symbol ?? "",
      name: asset.name ?? "",
      rank: num(asset.cmc_rank),
      price: num(q.price),
      volume24h: vol,
      volumeChange24h: volChange,
      percentChange24h: num(q.percent_change_24h),
      confirmed: num(q.percent_change_24h) > 0,
    });
  }
  rows.sort((a, b) => b.volumeChange24h - a.volumeChange24h);
  return rows.slice(0, n);
}

export interface Regime {
  label: "risk-on" | "risk-off" | "sideways";
  totalMarketCap: number;
  totalMarketCapChange24hPct: number;
  totalVolume24h: number;
  btcDominance: number;
  btcDominanceChange24hPct: number;
  ethDominance: number;
  activeCryptocurrencies: number | null;
  rotation: string;
}

export function marketRegime(globalMetrics: CmcGlobalMetrics): Regime {
  const q = quoteOf(globalMetrics);
  const mcapChange = num(q.total_market_cap_yesterday_percentage_change);
  const btcDom = num(globalMetrics.btc_dominance);
  const btcDomChange = num(globalMetrics.btc_dominance_24h_percentage_change);
  const label = mcapChange >= 1.5 ? "risk-on" : mcapChange <= -1.5 ? "risk-off" : "sideways";
  const rotation =
    btcDomChange > 0.1
      ? "into BTC (flight to quality)"
      : btcDomChange < -0.1
        ? "into altcoins"
        : "no clear rotation";
  return {
    label,
    totalMarketCap: num(q.total_market_cap),
    totalMarketCapChange24hPct: mcapChange,
    totalVolume24h: num(q.total_volume_24h),
    btcDominance: btcDom,
    btcDominanceChange24hPct: btcDomChange,
    ethDominance: num(globalMetrics.eth_dominance),
    activeCryptocurrencies:
      typeof globalMetrics.active_cryptocurrencies === "number"
        ? globalMetrics.active_cryptocurrencies
        : null,
    rotation,
  };
}

export function assetRiskFlags(asset: CmcAsset): string[] {
  const flags: string[] = [];
  const q = quoteOf(asset);
  const priceChange = Math.abs(num(q.percent_change_24h));
  const vol = num(q.volume_24h);
  const mcap = num(q.market_cap);
  if (mcap > 0) {
    const turnover = vol / mcap;
    if (priceChange >= 10 && turnover < 0.02) {
      flags.push(
        "unconfirmed move: |24h change| >= 10% on turnover < 2% of market cap — thin liquidity, treat with care",
      );
    }
    if (turnover > 1.0) {
      flags.push(
        "extreme turnover: 24h volume exceeds market cap — churn/wash risk, verify on-exchange",
      );
    }
  }
  if (
    num(q.percent_change_1h) * num(q.percent_change_24h) < 0 &&
    Math.abs(num(q.percent_change_1h)) >= 2
  ) {
    flags.push("1h move opposes the 24h trend — possible reversal");
  }
  return flags;
}
