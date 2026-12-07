// Brief construction — the MarketScout analysis, unchanged in spirit from
// the original: deterministic signals over CMC data, rendered as a Markdown
// brief a human can act on plus a JSON alert stream for automations.
// The T3 difference is where the watchlist comes from: the user's own
// T3 tenant (see watchlist.ts), not a local file or our server.

import type { CmcTransport } from "./cmc.js";
import {
  assetRiskFlags,
  marketRegime,
  quoteOf,
  topMovers,
  volumeSurges,
} from "./signals.js";
import type { Watchlist } from "./types.js";

export interface Alert {
  type: "volume_surge" | "risk_flag";
  symbol: string;
  confirmed?: boolean;
  message: string;
}

export interface BriefResult {
  markdown: string;
  alerts: Alert[];
  cmcCreditsUsed: number;
  watchlistSymbols: string[];
}

function fmtUsd(v: number): string {
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1) return `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  return `$${v.toFixed(8).replace(/0+$/, "").replace(/\.$/, ".0")}`;
}

function fmtPct(v: number): string {
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

export async function buildBrief(
  cmc: CmcTransport,
  watchlist: Watchlist,
  now: Date = new Date(),
): Promise<BriefResult> {
  const [keyInfo, listings, globalMetrics] = await Promise.all([
    cmc.keyInfo(),
    cmc.listings(200),
    cmc.globalMetrics(),
  ]);
  const symbols = watchlist.symbols;
  const [quotes, info] = await Promise.all([
    cmc.quotes(symbols),
    cmc.info(symbols),
  ]);

  const regime = marketRegime(globalMetrics);
  const gainers = topMovers(listings, 5, "gainers");
  const losers = topMovers(listings, 5, "losers");
  const surges = volumeSurges(listings, 5);

  const alerts: Alert[] = [];
  for (const s of surges) {
    alerts.push({
      type: "volume_surge",
      symbol: s.symbol,
      confirmed: s.confirmed,
      message: s.confirmed
        ? `${s.symbol} volume +${s.volumeChange24h.toFixed(2)}% and price confirms (${fmtPct(s.percentChange24h)})`
        : `${s.symbol} volume +${s.volumeChange24h.toFixed(2)}% but price does not confirm (${fmtPct(s.percentChange24h)}) — fade candidate`,
    });
  }

  const lines: string[] = [];
  const stamp = now.toISOString().replace("T", " ").slice(0, 16) + " UTC";
  lines.push(`# MarketScout Brief — ${stamp}`);
  lines.push("");
  lines.push(
    `**Regime: ${regime.label.toUpperCase()}** · total market cap ${fmtUsd(regime.totalMarketCap)} ` +
      `(${fmtPct(regime.totalMarketCapChange24hPct)} 24h) · 24h volume ${fmtUsd(regime.totalVolume24h)} · ` +
      `BTC dominance ${regime.btcDominance.toFixed(1)}% (${fmtPct(regime.btcDominanceChange24hPct)}) · ` +
      `rotation: ${regime.rotation}.`,
  );
  lines.push("");
  lines.push("## Top movers (liquid, 24h)");
  lines.push("");
  lines.push("| # | Asset | Price | 24h | 7d | Volume 24h |");
  lines.push("|---|-------|-------|-----|----|------------|");
  for (const m of [...gainers, ...losers]) {
    lines.push(
      `| ${m.rank} | ${m.symbol} | ${fmtUsd(m.price)} | ${fmtPct(m.percentChange24h)} | ${fmtPct(m.percentChange7d)} | ${fmtUsd(m.volume24h)} |`,
    );
  }
  lines.push("");
  lines.push("## Volume surges (24h volume change)");
  lines.push("");
  if (surges.length === 0) lines.push("- none above the liquidity floor");
  for (const s of surges) {
    lines.push(
      `- **${s.symbol}** volume +${s.volumeChange24h.toFixed(2)}% to ${fmtUsd(s.volume24h)}, price ${fmtPct(s.percentChange24h)} ` +
        (s.confirmed ? "(confirmed by price)" : "(NOT confirmed by price — watch for a fade)"),
    );
  }
  lines.push("");
  lines.push("## Your watchlist (private — stored in your T3 tenant)");
  lines.push("");

  let portfolioValue = 0;
  let hasAmounts = false;
  for (const symbol of symbols) {
    const asset = quotes[symbol];
    if (!asset) {
      lines.push(`- **${symbol}** — no CMC quote available`);
      continue;
    }
    const q = quoteOf(asset);
    const holding = watchlist.holdings.find((h) => h.symbol === symbol);
    let holdingText = "";
    if (holding?.amount !== undefined) {
      hasAmounts = true;
      const value = holding.amount * q.price;
      portfolioValue += value;
      holdingText = ` — holding ${holding.amount} (≈ ${fmtUsd(value)})`;
    }
    const tags = info[symbol]?.tags?.length ? ` — tags: ${info[symbol].tags!.join(", ")}` : "";
    lines.push(
      `- **${symbol}** ${fmtUsd(q.price)} (${fmtPct(q.percent_change_24h)} 24h, ${fmtPct(q.percent_change_7d)} 7d)${holdingText}${tags}`,
    );
    for (const flag of assetRiskFlags(asset)) {
      lines.push(`  - ⚠ ${flag}`);
      alerts.push({ type: "risk_flag", symbol, message: flag });
    }
  }
  if (hasAmounts) {
    lines.push("");
    lines.push(`**Watchlist value (at CMC prices): ${fmtUsd(portfolioValue)}**`);
  }
  lines.push("");
  lines.push(
    `_Data: CoinMarketCap Pro API (${cmc.source}). Plan: ${keyInfo.planName}; ` +
      `CMC credits left this month: ${keyInfo.creditsLeftMonth}. ` +
      `Signals are deterministic heuristics, not financial advice._`,
  );
  lines.push("");

  return {
    markdown: lines.join("\n"),
    alerts,
    cmcCreditsUsed: 5,
    watchlistSymbols: symbols,
  };
}
