// Run orchestration: connect a T3 session, do the work, and record the
// usage event that feeds the traction dashboard. The event is written AFTER
// the work, with the session's own counters: T3 ops performed in this run
// and the credit delta reported by the platform ledger (real mode) or the
// simulator (mock mode).

import type { T3Session } from "./t3.js";
import type { CmcTransport } from "./cmc.js";
import { buildBrief, type BriefResult } from "./brief.js";
import { loadWatchlist, saveWatchlist } from "./watchlist.js";
import { UsageLedger } from "./analytics.js";
import type { UsageEvent, Watchlist } from "./types.js";

async function record(
  ledger: UsageLedger,
  session: T3Session,
  action: UsageEvent["action"],
  opsBefore: number,
  creditsUsed: number,
): Promise<UsageEvent> {
  const event: UsageEvent = {
    ts: new Date().toISOString(),
    did: session.did,
    source: session.source,
    action,
    t3Ops: Math.max(0, session.opsPerformed - opsBefore),
    creditsUsed,
  };
  await ledger.append(event);
  return event;
}

export interface BriefRunResult {
  brief: BriefResult;
  event: UsageEvent;
  balanceCredits: number;
}

export async function runBrief(
  session: T3Session,
  cmc: CmcTransport,
  ledger: UsageLedger,
): Promise<BriefRunResult> {
  const opsBefore = session.opsPerformed;
  const baseline = await session.usageSnapshot();
  const watchlist = await loadWatchlist(session);
  const brief = await buildBrief(cmc, watchlist);
  const after = await session.usageSnapshot();
  const event = await record(
    ledger,
    session,
    "brief",
    opsBefore,
    after.creditsUsedSinceLastSnapshot,
  );
  void baseline;
  return { brief, event, balanceCredits: after.balanceCredits };
}

export async function runWhoami(
  session: T3Session,
  ledger: UsageLedger,
): Promise<{ did: string; balanceCredits: number; event: UsageEvent }> {
  const opsBefore = session.opsPerformed;
  await session.usageSnapshot();
  const after = await session.usageSnapshot();
  const event = await record(
    ledger,
    session,
    "whoami",
    opsBefore,
    after.creditsUsedSinceLastSnapshot,
  );
  return { did: session.did, balanceCredits: after.balanceCredits, event };
}

export async function runWatchlistShow(
  session: T3Session,
  ledger: UsageLedger,
): Promise<{ watchlist: Watchlist; event: UsageEvent }> {
  const opsBefore = session.opsPerformed;
  await session.usageSnapshot();
  const watchlist = await loadWatchlist(session);
  const after = await session.usageSnapshot();
  const event = await record(
    ledger,
    session,
    "watchlist-get",
    opsBefore,
    after.creditsUsedSinceLastSnapshot,
  );
  return { watchlist, event };
}

export async function runWatchlistSet(
  session: T3Session,
  ledger: UsageLedger,
  watchlist: Watchlist,
): Promise<{ watchlist: Watchlist; event: UsageEvent }> {
  const opsBefore = session.opsPerformed;
  await session.usageSnapshot();
  const saved = await saveWatchlist(session, watchlist);
  const after = await session.usageSnapshot();
  const event = await record(
    ledger,
    session,
    "watchlist-set",
    opsBefore,
    after.creditsUsedSinceLastSnapshot,
  );
  return { watchlist: saved, event };
}
