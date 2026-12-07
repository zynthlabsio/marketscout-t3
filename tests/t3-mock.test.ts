import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.MS_MOCK_STATE = join(tmpdir(), `ms-mock-t3-${process.pid}.json`);

import {
  connectMock,
  mockDidForKey,
  resetMockNetwork,
  MOCK_START_BALANCE_CREDITS,
  MOCK_COST_ENTRY_GET,
  MOCK_COST_ENTRY_SET,
} from "../src/t3-mock.js";

beforeEach(() => resetMockNetwork());

test("same key yields the same DID across sessions; different key differs", async () => {
  const a1 = await connectMock({ apiKey: "alice-key" });
  const a2 = await connectMock({ apiKey: "alice-key" });
  const b = await connectMock({ apiKey: "bob-key" });
  assert.equal(a1.did, a2.did);
  assert.equal(a1.did, mockDidForKey("alice-key"));
  assert.notEqual(a1.did, b.did);
  assert.match(a1.did, /^did:t3n:[0-9a-f]{64}$/);
  assert.equal(a1.source, "mock");
});

test("store is shared across sessions with the same key (server-side simulation)", async () => {
  const writer = await connectMock({ apiKey: "shared-key" });
  await writer.store.set("watchlist.json", "{\"symbols\":[\"BTC\"]}");
  const reader = await connectMock({ apiKey: "shared-key" });
  assert.equal(await reader.store.get("watchlist.json"), "{\"symbols\":[\"BTC\"]}");
  const stranger = await connectMock({ apiKey: "other-key" });
  assert.equal(await stranger.store.get("watchlist.json"), null);
});

test("missing key returns null, not an error", async () => {
  const s = await connectMock({ apiKey: "k" });
  assert.equal(await s.store.get("nope"), null);
});

test("empty api key is rejected", async () => {
  await assert.rejects(() => connectMock({ apiKey: "" }), /required/);
});

test("credits: ops debit the balance; snapshot reports the delta", async () => {
  const s = await connectMock({ apiKey: "credit-key" });
  const first = await s.usageSnapshot();
  assert.equal(first.balanceCredits, MOCK_START_BALANCE_CREDITS);
  assert.equal(first.creditsUsedSinceLastSnapshot, 0);

  await s.store.set("a", "1"); // MOCK_COST_ENTRY_SET
  await s.store.get("a"); // MOCK_COST_ENTRY_GET
  const second = await s.usageSnapshot();
  assert.equal(
    second.balanceCredits,
    MOCK_START_BALANCE_CREDITS - MOCK_COST_ENTRY_SET - MOCK_COST_ENTRY_GET,
  );
  assert.equal(
    second.creditsUsedSinceLastSnapshot,
    MOCK_COST_ENTRY_SET + MOCK_COST_ENTRY_GET,
  );

  const third = await s.usageSnapshot();
  assert.equal(third.creditsUsedSinceLastSnapshot, 0);
});

test("ops counter counts auth + store + snapshot calls", async () => {
  const s = await connectMock({ apiKey: "ops-key" });
  assert.equal(s.opsPerformed, 2); // handshake + authenticate
  await s.store.get("x");
  assert.equal(s.opsPerformed, 3);
});
