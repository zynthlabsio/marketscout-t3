import { test } from "node:test";
import assert from "node:assert/strict";
import { connectApp } from "../src/connect.js";
import { connectReal } from "../src/t3-real.js";
import { mockDidForKey } from "../src/t3-mock.js";

test("offline mode connects the mock with the given identity", async () => {
  const s = await connectApp({ offline: true, as: "alice" });
  assert.equal(s.source, "mock");
  assert.equal(s.did, mockDidForKey("alice"));
});

test("real mode without T3N_API_KEY fails fast with a claim-page pointer", async () => {
  const saved = process.env.T3N_API_KEY;
  delete process.env.T3N_API_KEY;
  try {
    await assert.rejects(() => connectApp({}), /T3N_API_KEY is not set/);
  } finally {
    if (saved !== undefined) process.env.T3N_API_KEY = saved;
  }
});

test("real connect rejects an empty key before any network work", async () => {
  await assert.rejects(() => connectReal({ apiKey: "" }), /T3N_API_KEY is not set/);
});
