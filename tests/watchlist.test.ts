import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.MS_MOCK_STATE = join(tmpdir(), `ms-mock-watchlist-${process.pid}.json`);

import { connectMock, resetMockNetwork } from "../src/t3-mock.js";
import { loadWatchlist, saveWatchlist, DEFAULT_WATCHLIST } from "../src/watchlist.js";

beforeEach(() => resetMockNetwork());

test("default watchlist when nothing is stored in T3", async () => {
  const s = await connectMock({ apiKey: "fresh-user" });
  const wl = await loadWatchlist(s);
  assert.deepEqual(wl.symbols, DEFAULT_WATCHLIST.symbols);
  assert.deepEqual(wl.holdings, []);
});

test("saved watchlist is readable from a NEW session with the same key", async () => {
  const writer = await connectMock({ apiKey: "saver" });
  await saveWatchlist(writer, {
    symbols: ["btc", "ETH", "btc"],
    holdings: [{ symbol: "btc", amount: 0.5 }],
    updatedAt: "",
  });
  const reader = await connectMock({ apiKey: "saver" });
  const wl = await loadWatchlist(reader);
  assert.deepEqual(wl.symbols, ["BTC", "ETH"]); // uppercased + deduped
  assert.deepEqual(wl.holdings, [{ symbol: "BTC", amount: 0.5 }]);
  assert.ok(wl.updatedAt.length > 0);
});

test("watchlists are isolated per DID", async () => {
  const a = await connectMock({ apiKey: "user-a" });
  await saveWatchlist(a, { symbols: ["DOGE"], holdings: [], updatedAt: "" });
  const b = await connectMock({ apiKey: "user-b" });
  const wlB = await loadWatchlist(b);
  assert.deepEqual(wlB.symbols, DEFAULT_WATCHLIST.symbols);
});
