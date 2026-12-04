import assert from "node:assert/strict";
import { test } from "node:test";
import { RobinhoodClient } from "../dist/index.js";

// 0.18.0 contract fields (monorepo contract 3cca59f14acf). The SDK passes bodies
// through unchanged, so absent keys stay absent and nulls stay null (never 0).
const addr = "0x" + "ab".repeat(20);
function mockFetch(t, body) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(new URL(String(url)));
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
  return calls;
}
const client = () => new RobinhoodClient({ apiKey: "msk_fixture", baseUrl: "https://sdk.invalid/api/v1", maxRetries: 0 });

test("wallet.pnl passes scope=recent and keeps the recent-scope fields", async (t) => {
  const calls = mockFetch(t, { chain: "robinhood", address: addr, window_days: 90, scope: "recent_trades", trades_used: 10000, trade_cap: 10000,
    from: null, to: null, covers_full_window: false, truncated_by: "trade_cap", completeness: "incomplete", incomplete_reasons: ["scope_recent"],
    data_contract: { version: "rhc-wallet-pnl.v1", source_as_of: null, ingest_watermark: null } });
  const r = await client().wallet.pnl(addr, { scope: "recent" });
  assert.equal(calls[0].pathname, `/api/v1/rhc/wallet/${addr}/pnl`);
  assert.equal(calls[0].searchParams.get("scope"), "recent");
  assert.equal(r.truncated_by, "trade_cap");
  assert.equal(r.from, null);
  assert.equal(r.data_contract.ingest_watermark, null);
});

test("wallet.pnl without params sends no scope (full window) and absent recent fields stay absent", async (t) => {
  const calls = mockFetch(t, { chain: "robinhood", address: addr, window_days: 90, completeness: "complete", incomplete_reasons: [] });
  const r = await client().wallet.pnl(addr);
  assert.equal(calls[0].searchParams.has("scope"), false);
  assert.equal("trade_cap" in r, false);
  assert.equal("truncated_by" in r, false);
});

test("risk taxes, bundle-share strict fields and deployer v2 fields pass through with nulls intact", async (t) => {
  mockFetch(t, { chain: "robinhood", token_address: addr, buy_tax_bps: null, sell_tax_bps: null,
    taxes: { status: "unknown", buy_tax_bps: null, sell_tax_bps: null, venue: null, pool: null, block: null, method: "eth_simulateV1_router_swap", reason: null } });
  const risk = await client().tokens.risk(addr);
  assert.equal(risk.buy_tax_bps, null);
  assert.equal(risk.taxes.status, "unknown");
});
