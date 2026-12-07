// Public web surface: a static landing page + the live usage dashboard.
//
// Deliberately thin: the server NEVER receives a T3 API key. Users run the
// CLI on their own machine with their own key; this page only explains the
// tool and shows the aggregated, DID-level traction numbers.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { UsageLedger, renderDashboardHtml, summarize } from "./analytics.js";

const APP_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ledger = new UsageLedger(process.env.MS_LEDGER ?? join(APP_ROOT, "data", "usage.jsonl"));
const port = Number(process.env.PORT ?? 8787);

const server = createServer(async (req, res) => {
  try {
    if (req.url === "/" || req.url === "/index.html") {
      const html = await readFile(join(APP_ROOT, "public", "index.html"), "utf8");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }
    if (req.url === "/dashboard") {
      const summary = summarize(await ledger.readAll());
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(renderDashboardHtml(summary, new Date().toISOString()));
      return;
    }
    if (req.url === "/api/summary") {
      const summary = summarize(await ledger.readAll());
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(summary, null, 2));
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  } catch (err) {
    res.writeHead(500, { "content-type": "text/plain" });
    res.end(err instanceof Error ? err.message : "error");
  }
});

server.listen(port, () => {
  console.log(`MarketScout-T3 site on http://localhost:${port} (dashboard at /dashboard)`);
});
