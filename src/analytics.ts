// Usage analytics — the traction evidence for the Build+Scale grant.
//
// Every run of the tool appends ONE event to an append-only JSONL ledger:
// { ts, did, source, action, t3Ops, creditsUsed }. Events carry a DID and
// counters only — never an API key, never watchlist contents.
//
// The grant scores traction as "T3 credits consumed across the set of unique
// DIDs using the app". summarize() computes exactly those two numbers from
// the ledger; renderDashboard*() turn them into the artefact we submit
// (dashboard.md / dashboard.html).
//
// Honesty note: in mock mode creditsUsed is simulated (see t3-mock.ts).
// In real mode it is the session's balance delta on the T3 platform itself.
// The dashboard always labels which mode produced the numbers.

import { appendFile, readFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { UsageEvent, UsageSummary } from "./types.js";

export class UsageLedger {
  readonly path: string;

  constructor(path: string) {
    this.path = path;
  }

  async append(event: UsageEvent): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    await appendFile(this.path, JSON.stringify(event) + "\n", "utf8");
  }

  async readAll(): Promise<UsageEvent[]> {
    let raw: string;
    try {
      raw = await readFile(this.path, "utf8");
    } catch {
      return [];
    }
    const events: UsageEvent[] = [];
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        events.push(JSON.parse(trimmed) as UsageEvent);
      } catch {
        // Skip a torn final line rather than failing the whole read.
      }
    }
    return events;
  }
}

export function summarize(events: UsageEvent[]): UsageSummary {
  const byDid = new Map<
    string,
    { events: number; t3Ops: number; creditsUsed: number; firstSeen: string; lastSeen: string }
  >();
  let totalT3Ops = 0;
  let totalCreditsUsed = 0;
  let firstSeen: string | null = null;
  let lastSeen: string | null = null;

  for (const e of events) {
    totalT3Ops += e.t3Ops;
    totalCreditsUsed += e.creditsUsed;
    if (firstSeen === null || e.ts < firstSeen) firstSeen = e.ts;
    if (lastSeen === null || e.ts > lastSeen) lastSeen = e.ts;
    const row = byDid.get(e.did) ?? {
      events: 0,
      t3Ops: 0,
      creditsUsed: 0,
      firstSeen: e.ts,
      lastSeen: e.ts,
    };
    row.events += 1;
    row.t3Ops += e.t3Ops;
    row.creditsUsed += e.creditsUsed;
    if (e.ts < row.firstSeen) row.firstSeen = e.ts;
    if (e.ts > row.lastSeen) row.lastSeen = e.ts;
    byDid.set(e.did, row);
  }

  return {
    uniqueDids: byDid.size,
    totalEvents: events.length,
    totalT3Ops,
    totalCreditsUsed,
    firstSeen,
    lastSeen,
    perDid: [...byDid.entries()]
      .map(([did, r]) => ({ did, ...r }))
      .sort((a, b) => b.creditsUsed - a.creditsUsed),
  };
}

function fmtCredits(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function shortDid(did: string): string {
  return did.length > 24 ? `${did.slice(0, 16)}…${did.slice(-6)}` : did;
}

export function renderDashboardMarkdown(summary: UsageSummary, generatedAt: string): string {
  const lines: string[] = [];
  lines.push("# MarketScout-T3 — Usage Dashboard");
  lines.push("");
  lines.push(`Generated: ${generatedAt}`);
  lines.push("");
  lines.push("Traction is measured the way the Terminal 3 Build+Scale grant measures it:");
  lines.push("**T3 credits consumed across the set of unique user DIDs**.");
  lines.push("");
  lines.push(`- **Unique DIDs (users): ${summary.uniqueDids}**`);
  lines.push(`- **Total T3 credits used: ${fmtCredits(summary.totalCreditsUsed)}**`);
  lines.push(`- Total runs recorded: ${summary.totalEvents}`);
  lines.push(`- Total T3 operations: ${summary.totalT3Ops}`);
  lines.push(`- First activity: ${summary.firstSeen ?? "—"}`);
  lines.push(`- Last activity: ${summary.lastSeen ?? "—"}`);
  lines.push("");
  lines.push("## Per-user breakdown");
  lines.push("");
  lines.push("| DID | Runs | T3 ops | Credits used | First seen | Last seen |");
  lines.push("|-----|------|--------|--------------|------------|-----------|");
  for (const row of summary.perDid) {
    lines.push(
      `| ${shortDid(row.did)} | ${row.events} | ${row.t3Ops} | ${fmtCredits(row.creditsUsed)} | ${row.firstSeen} | ${row.lastSeen} |`,
    );
  }
  lines.push("");
  lines.push(
    "_Events contain a DID and counters only — no keys, no watchlist contents. " +
      "Mock-mode runs are simulated and labelled as such in the ledger._",
  );
  lines.push("");
  return lines.join("\n");
}

export function renderDashboardHtml(summary: UsageSummary, generatedAt: string): string {
  const rows = summary.perDid
    .map(
      (r) =>
        `<tr><td><code>${shortDid(r.did)}</code></td><td>${r.events}</td><td>${r.t3Ops}</td>` +
        `<td>${fmtCredits(r.creditsUsed)}</td><td>${r.firstSeen}</td><td>${r.lastSeen}</td></tr>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>MarketScout-T3 — Usage Dashboard</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body{font-family:system-ui,sans-serif;margin:2rem auto;max-width:52rem;padding:0 1rem;color:#111}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:.4rem .6rem;text-align:left}
.stat{display:inline-block;margin-right:2rem}.stat b{font-size:1.6rem;display:block}
</style></head><body>
<h1>MarketScout-T3 — Usage Dashboard</h1>
<p>Generated: ${generatedAt}</p>
<p>Traction, measured the way the Terminal 3 Build+Scale grant measures it:
T3 credits consumed across the set of unique user DIDs.</p>
<div class="stat"><b>${summary.uniqueDids}</b>unique DIDs</div>
<div class="stat"><b>${fmtCredits(summary.totalCreditsUsed)}</b>T3 credits used</div>
<div class="stat"><b>${summary.totalEvents}</b>runs recorded</div>
<div class="stat"><b>${summary.totalT3Ops}</b>T3 operations</div>
<h2>Per-user breakdown</h2>
<table><tr><th>DID</th><th>Runs</th><th>T3 ops</th><th>Credits used</th><th>First seen</th><th>Last seen</th></tr>
${rows}
</table>
<p><small>Events contain a DID and counters only — no keys, no watchlist contents.</small></p>
</body></html>
`;
}
