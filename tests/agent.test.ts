import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.MS_MOCK_STATE = join(tmpdir(), `ms-mock-agent-${process.pid}.json`);

import { connectMock, resetMockNetwork } from "../src/t3-mock.js";
import { FixtureCmcTransport } from "../src/cmc.js";
import { UsageLedger } from "../src/analytics.js";
import { runBrief, runWatchlistSet } from "../src/agent.js";

beforeEach(() => resetMockNetwork());

async function tmpLedger(): Promise<UsageLedger> {
  const dir = await mkdtemp(join(tmpdir(), "ms-t3-"));
  return new UsageLedger(join(dir, "usage.jsonl"));
}

test("brief run: markdown + alerts + a recorded usage event with real counters", async () => {
  const session = await connectMock({ apiKey: "brief-user" });
  const ledger = await tmpLedger();
  const { brief, event, balanceCredits } = await runBrief(
    session,
    new FixtureCmcTransport(),
    ledger,
  );

  assert.match(brief.markdown, /# MarketScout Brief/);
  assert.match(brief.markdown, /Regime: RISK-ON/);
  assert.match(brief.markdown, /Your watchlist/);
  assert.ok(brief.alerts.length > 0);
  assert.ok(brief.alerts.every((a) => a.symbol && a.message));

  assert.equal(event.action, "brief");
  assert.equal(event.did, session.did);
  assert.equal(event.source, "mock");
  assert.ok(event.t3Ops >= 3, `expected >=3 T3 ops, got ${event.t3Ops}`);
  assert.ok(event.creditsUsed > 0, "watchlist read must consume simulated credits");
  assert.ok(balanceCredits < 20_000);

  const events = await ledger.readAll();
  assert.equal(events.length, 1);
  assert.equal(events[0].did, session.did);
});

test("watchlist set in one session shapes the brief of the next session", async () => {
  const ledger = await tmpLedger();
  const writer = await connectMock({ apiKey: "shaper" });
  await runWatchlistSet(writer, ledger, {
    symbols: ["BTC"],
    holdings: [{ symbol: "BTC", amount: 2 }],
    updatedAt: "",
  });

  const reader = await connectMock({ apiKey: "shaper" });
  const { brief } = await runBrief(reader, new FixtureCmcTransport(), ledger);
  assert.deepEqual(brief.watchlistSymbols, ["BTC"]);
  assert.match(brief.markdown, /holding 2/);
  assert.match(brief.markdown, /Watchlist value/);

  const events = await ledger.readAll();
  assert.deepEqual(events.map((e) => e.action), ["watchlist-set", "brief"]);
  assert.ok(events.every((e) => e.did === writer.did));
});

test("ledger file is JSONL with one object per line", async () => {
  const ledger = await tmpLedger();
  const session = await connectMock({ apiKey: "jsonl-user" });
  await runBrief(session, new FixtureCmcTransport(), ledger);
  const raw = await readFile(ledger.path, "utf8");
  const lines = raw.trim().split("\n");
  assert.equal(lines.length, 1);
  const parsed = JSON.parse(lines[0]);
  assert.equal(parsed.did, session.did);
});
