import { test } from "node:test";
import assert from "node:assert/strict";
import { FixtureCmcTransport } from "../src/cmc.js";
import {
  assetRiskFlags,
  isStablecoin,
  marketRegime,
  topMovers,
  volumeSurges,
} from "../src/signals.js";
import type { CmcAsset } from "../src/types.js";

const cmc = new FixtureCmcTransport();

test("top movers: liquidity floor, direction, no stablecoins", async () => {
  const listings = await cmc.listings(200);
  const gainers = topMovers(listings, 5, "gainers");
  assert.ok(gainers.length > 0 && gainers.length <= 5);
  for (const g of gainers) {
    assert.ok(g.percentChange24h > 0);
    assert.ok(g.volume24h >= 1_000_000);
    assert.ok(!isStablecoin({ symbol: g.symbol }));
  }
  const sorted = [...gainers].sort((a, b) => b.percentChange24h - a.percentChange24h);
  assert.deepEqual(gainers.map((g) => g.symbol), sorted.map((g) => g.symbol));

  const losers = topMovers(listings, 5, "losers");
  for (const l of losers) assert.ok(l.percentChange24h < 0);
});

test("volume surges: threshold + price confirmation flag", async () => {
  const listings = await cmc.listings(200);
  const surges = volumeSurges(listings, 5);
  assert.ok(surges.length > 0);
  for (const s of surges) {
    assert.ok(s.volumeChange24h >= 50);
    assert.equal(s.confirmed, s.percentChange24h > 0);
  }
});

test("market regime from the recorded fixture (matches the original sample brief)", async () => {
  const gm = await cmc.globalMetrics();
  const regime = marketRegime(gm);
  assert.equal(regime.label, "risk-on"); // fixture total mcap +2.14% 24h
  assert.equal(regime.rotation, "into altcoins"); // fixture BTC dominance drift -0.15%
  assert.ok(regime.totalMarketCap > 0);
});

test("risk flags: unconfirmed move and reversal are detected", () => {
  const thin: CmcAsset = {
    symbol: "THIN",
    quote: {
      USD: {
        price: 1,
        percent_change_1h: 0.5,
        percent_change_24h: 15,
        volume_24h: 100_000,
        market_cap: 50_000_000, // turnover 0.2% < 2%
      },
    },
  };
  const flags = assetRiskFlags(thin);
  assert.ok(flags.some((f) => f.includes("unconfirmed move")));

  const reversal: CmcAsset = {
    symbol: "REV",
    quote: {
      USD: {
        price: 1,
        percent_change_1h: -3,
        percent_change_24h: 5,
        volume_24h: 5_000_000,
        market_cap: 100_000_000,
      },
    },
  };
  assert.ok(assetRiskFlags(reversal).some((f) => f.includes("possible reversal")));

  const calm: CmcAsset = {
    symbol: "CALM",
    quote: {
      USD: {
        price: 1,
        percent_change_1h: 0.4,
        percent_change_24h: 2,
        volume_24h: 5_000_000,
        market_cap: 100_000_000,
      },
    },
  };
  assert.deepEqual(assetRiskFlags(calm), []);
});
