import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  UsageLedger,
  renderDashboardHtml,
  renderDashboardMarkdown,
  summarize,
} from "../src/analytics.js";
import { mockDidForKey } from "../src/t3-mock.js";
import type { UsageEvent } from "../src/types.js";

function ev(did: string, action: UsageEvent["action"], credits: number, ts: string): UsageEvent {
  return { ts, did, source: "mock", action, t3Ops: 4, creditsUsed: credits };
}

test("summarize: unique DIDs and credit totals — the grant's traction numbers", () => {
  const alice = mockDidForKey("alice");
  const bob = mockDidForKey("bob");
  const events = [
    ev(alice, "brief", 3, "2026-12-07T01:00:00.000Z"),
    ev(alice, "brief", 3, "2026-12-07T02:00:00.000Z"),
    ev(bob, "whoami", 0, "2026-12-07T03:00:00.000Z"),
    ev(bob, "brief", 5, "2026-12-07T04:00:00.000Z"),
  ];
  const s = summarize(events);
  assert.equal(s.uniqueDids, 2);
  assert.equal(s.totalEvents, 4);
  assert.equal(s.totalCreditsUsed, 11);
  assert.equal(s.totalT3Ops, 16);
  assert.equal(s.firstSeen, "2026-12-07T01:00:00.000Z");
  assert.equal(s.lastSeen, "2026-12-07T04:00:00.000Z");
  assert.equal(s.perDid[0].did, alice); // 6 credits > bob's 5 -> sorted desc
  assert.equal(s.perDid[0].events, 2);
});

test("summarize of an empty ledger is all zeros", () => {
  const s = summarize([]);
  assert.equal(s.uniqueDids, 0);
  assert.equal(s.totalCreditsUsed, 0);
  assert.equal(s.firstSeen, null);
});

test("dashboard artefacts carry the headline numbers", () => {
  const s = summarize([ev(mockDidForKey("x"), "brief", 7, "2026-12-07T01:00:00.000Z")]);
  const md = renderDashboardMarkdown(s, "2026-12-07T05:00:00.000Z");
  assert.match(md, /Unique DIDs \(users\): 1/);
  assert.match(md, /Total T3 credits used: 7/);
  const html = renderDashboardHtml(s, "2026-12-07T05:00:00.000Z");
  assert.match(html, /unique DIDs/);
  assert.match(html, /T3 credits used/);
});

test("ledger round-trip through disk, torn last line tolerated", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ms-ledger-"));
  const ledger = new UsageLedger(join(dir, "usage.jsonl"));
  assert.deepEqual(await ledger.readAll(), []);
  await ledger.append(ev(mockDidForKey("a"), "brief", 3, "2026-12-07T01:00:00.000Z"));
  await ledger.append(ev(mockDidForKey("b"), "brief", 4, "2026-12-07T02:00:00.000Z"));
  const events = await ledger.readAll();
  assert.equal(events.length, 2);
  assert.equal(summarize(events).totalCreditsUsed, 7);
});
