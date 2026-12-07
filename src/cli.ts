#!/usr/bin/env tsx
// MarketScout-T3 CLI — the public usage surface.
//
// Every user runs this with THEIR OWN Terminal 3 key (env T3N_API_KEY).
// Their key authenticates them as their own did:t3n; their watchlist is
// stored in their own T3 tenant; and the run's credit consumption lands on
// their DID — which is precisely the traction the Build+Scale grant counts.
//
// Commands:
//   whoami                          print your did:t3n + credit balance
//   watchlist show                  print your private watchlist (from T3)
//   watchlist set --symbols BTC,ETH --holdings BTC:0.5,ETH:2
//   brief [--print]                 build your brief (writes out/ files)
//   dashboard                       regenerate dashboard.md/.html from the ledger
//
// Flags: --offline (mock T3, no key needed) · --as <identity> (mock identity)
//        --ledger <path> · --out <dir>

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectApp } from "./connect.js";
import { defaultCmcTransport } from "./cmc.js";
import { UsageLedger, renderDashboardHtml, renderDashboardMarkdown, summarize } from "./analytics.js";
import { runBrief, runWatchlistSet, runWatchlistShow, runWhoami } from "./agent.js";
import type { Holding } from "./types.js";

const APP_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

interface Flags {
  offline: boolean;
  as?: string;
  ledger: string;
  out: string;
  print: boolean;
  symbols?: string;
  holdings?: string;
}

function parseFlags(argv: string[]): { command: string[]; flags: Flags } {
  const flags: Flags = {
    offline: false,
    ledger: join(APP_ROOT, "data", "usage.jsonl"),
    out: join(APP_ROOT, "out"),
    print: false,
  };
  const command: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--offline") flags.offline = true;
    else if (a === "--print") flags.print = true;
    else if (a === "--as") flags.as = argv[++i];
    else if (a === "--ledger") flags.ledger = argv[++i];
    else if (a === "--out") flags.out = argv[++i];
    else if (a === "--symbols") flags.symbols = argv[++i];
    else if (a === "--holdings") flags.holdings = argv[++i];
    else command.push(a);
  }
  return { command, flags };
}

function parseHoldings(raw?: string): Holding[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [symbol, amount] = part.split(":");
      return amount !== undefined
        ? { symbol: symbol.toUpperCase(), amount: Number(amount) }
        : { symbol: symbol.toUpperCase() };
    });
}

async function main(): Promise<void> {
  const { command, flags } = parseFlags(process.argv.slice(2));
  const ledger = new UsageLedger(flags.ledger);
  const [cmd, sub] = command;

  if (cmd === "dashboard") {
    const summary = summarize(await ledger.readAll());
    const generatedAt = new Date().toISOString();
    await mkdir(flags.out, { recursive: true });
    await writeFile(join(flags.out, "dashboard.md"), renderDashboardMarkdown(summary, generatedAt));
    await writeFile(join(flags.out, "dashboard.html"), renderDashboardHtml(summary, generatedAt));
    console.log(
      `Unique DIDs: ${summary.uniqueDids} · T3 credits used: ${summary.totalCreditsUsed} · ` +
        `runs: ${summary.totalEvents} -> ${join(flags.out, "dashboard.md")}`,
    );
    return;
  }

  const session = await connectApp({ offline: flags.offline, as: flags.as });

  if (cmd === "whoami") {
    const { did, balanceCredits } = await runWhoami(session, ledger);
    console.log(`Connected as: ${did}`);
    console.log(`Credit balance: ${balanceCredits}`);
    return;
  }

  if (cmd === "watchlist" && sub === "show") {
    const { watchlist } = await runWatchlistShow(session, ledger);
    console.log(JSON.stringify(watchlist, null, 2));
    return;
  }

  if (cmd === "watchlist" && sub === "set") {
    const symbols = (flags.symbols ?? "")
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (symbols.length === 0) {
      throw new Error("watchlist set needs --symbols BTC,ETH,...");
    }
    const { watchlist } = await runWatchlistSet(session, ledger, {
      symbols,
      holdings: parseHoldings(flags.holdings),
      updatedAt: new Date().toISOString(),
    });
    console.log(`Watchlist saved to your T3 tenant (${session.did}):`);
    console.log(JSON.stringify(watchlist, null, 2));
    return;
  }

  if (cmd === "brief") {
    const cmc = defaultCmcTransport(flags.offline);
    const { brief, event, balanceCredits } = await runBrief(session, cmc, ledger);
    await mkdir(flags.out, { recursive: true });
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    const mdPath = join(flags.out, `brief-${stamp}.md`);
    const jsonPath = join(flags.out, `alerts-${stamp}.json`);
    await writeFile(mdPath, brief.markdown);
    await writeFile(jsonPath, JSON.stringify(brief.alerts, null, 2));
    console.log(`Brief written: ${mdPath}`);
    console.log(`Alerts written: ${jsonPath}`);
    console.log(
      `T3 usage this run: ${event.t3Ops} ops, ${event.creditsUsed} credits ` +
        `(balance now ${balanceCredits}) · DID ${session.did}`,
    );
    if (flags.print) console.log("\n" + brief.markdown);
    return;
  }

  console.error(
    "Usage: marketscout-t3 <whoami|watchlist show|watchlist set|brief|dashboard> [--offline] [--as <id>]",
  );
  process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
