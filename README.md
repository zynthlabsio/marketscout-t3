# MarketScout-T3 — private watchlist briefs on Terminal 3

MarketScout (originally built for the CoinMarketCap API Hackathon) reframed
for the **Terminal 3 Build+Scale Micro Grant**: the same deterministic
market-brief engine, but your **watchlist and holdings live in your own
Terminal 3 tenant** — under your own `did:t3n`, on T3 rails — instead of a
local file or someone else's server.

Every user runs the tool with **their own** T3 key. Their key authenticates
them as their own DID; their watchlist reads/writes consume **their** T3
credits under **their** DID. That is exactly the traction the grant scores:
*T3 credits consumed across the set of unique DIDs using the app* — and the
built-in dashboard (below) reports precisely those two numbers.

## Quickstart

```bash
npm install

# Offline demo — no key, no network (mock T3 + recorded CMC fixtures):
npx tsx src/cli.ts whoami --offline --as alice
npx tsx src/cli.ts watchlist set --offline --as alice --symbols BTC,ETH,SOL --holdings BTC:0.5,ETH:2
npx tsx src/cli.ts brief --offline --as alice --print
npm run dashboard
```

## Environment

| Variable | Needed for | Notes |
|----------|-----------|-------|
| `T3N_API_KEY` | real (live) mode | Your Terminal 3 developer key. Claim one at https://www.terminal3.io/claim-page (email OTP → key shown once → 20,000 sandbox credits). **Never hardcoded, never logged, never sent to our server.** |
| `CMC_API_KEY` | live CMC data | Optional. Without it, briefs use the bundled recorded CMC fixtures. |
| `MS_LEDGER` | optional | Path of the usage ledger JSONL (default `data/usage.jsonl`). |
| `MS_MOCK_STATE` | optional | Path of the mock-mode state file (default `data/mock-network.json`). |
| `PORT` | optional | Web server port (default 8787). |

## Live run (once you have a key)

```bash
export T3N_API_KEY=<your key from the claim page>
npm run whoami        # expect: Connected as: did:t3n:... + your credit balance
npx tsx src/cli.ts watchlist set --symbols BTC,ETH,SOL --holdings BTC:0.5,ETH:2
npm run brief         # writes out/brief-<ts>.md + out/alerts-<ts>.json
npm run dashboard     # writes out/dashboard.md + out/dashboard.html
npm run serve         # landing page + live dashboard at http://localhost:8787
```

The connect sequence is the official ADK quickstart, verbatim
(`setEnvironment` → `loadWasmComponent` → `T3nClient` → `handshake()` →
`authenticate()` → `did:t3n`), then storage via `TenantClient.maps`
(`entryGet`/`entrySet` on the caller's own tenant) and credit accounting via
`T3nClient.getBalance()` (session balance delta = credits consumed).

## Commands

- `whoami` — print your `did:t3n` and credit balance.
- `watchlist show` — print the watchlist stored in your T3 tenant.
- `watchlist set --symbols BTC,ETH --holdings BTC:0.5,ETH:2` — save it (in T3, not locally).
- `brief [--print]` — build the brief: regime call, liquidity-floored top
  movers, volume surges cross-checked against price, your watchlist with
  per-asset risk flags and portfolio value. Also writes a JSON alert stream.
- `dashboard` — regenerate the usage dashboard from the ledger.

## How traction is recorded

Each run appends one event to the usage ledger:
`{ ts, did, source, action, t3Ops, creditsUsed }` — a DID and counters only,
**never** a key and **never** watchlist contents. `dashboard` aggregates the
ledger into the grant's two headline numbers (unique DIDs, total credits
used) plus a per-DID breakdown, in Markdown and HTML. The web server exposes
the same aggregate at `/dashboard` and `/api/summary`; it never receives keys.

## Offline mode & the mock

`--offline` swaps the real T3 session for a mock that implements the **same
interface at the same boundary** as the quickstart session (connect →
`did:t3n`, tenant store get/set, balance/usage snapshots). The mock DID is
derived from the identity string (sha256 → `did:t3n:<hex>`) and its state is
persisted to a local file to mimic the server-side tenant map. Mock credit
costs are simulation constants (entryGet 1, entrySet 2, starting balance
20,000 = the sandbox grant); live numbers come from the platform itself.
A mock DID is **not** the DID the real network issues for a real key.

## Tests

```bash
npm test              # 23 offline tests (node:test via tsx) — no key, no network
npx tsc --noEmit      # full typecheck
```

## Layout

```
src/t3.ts        the T3 boundary interface (quickstart-shaped)
src/t3-real.ts   real session on @terminal3/t3n-sdk v5.45.0
src/t3-mock.ts   offline mock at the same boundary
src/watchlist.ts watchlist load/save through the T3 tenant store
src/cmc.ts       CMC transport: bundled fixtures | live API (CMC_API_KEY)
src/signals.ts   deterministic signals (port of the original signals.py)
src/brief.ts     brief + alerts construction
src/agent.ts     run orchestration + usage-event recording
src/analytics.ts ledger, summary, dashboard renderers
src/cli.ts       the public CLI surface
src/server.ts    landing page + live dashboard (never sees a key)
fixtures/        recorded CMC payloads for offline runs
tests/           offline test suite
```

## License

MIT. Built by Zynth Labs. Signals are deterministic heuristics, not
financial advice.
