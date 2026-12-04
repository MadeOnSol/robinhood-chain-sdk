import assert from "node:assert/strict";
import { test } from "node:test";
import { RobinhoodClient } from "../dist/index.js";

// Shapes recorded from the live keyed OpenAPI (2026-12-04):
// GET /rhc/tokens/{address}/intelligence, GET /rhc/tokens/{address}/top-traders
// (async FIFO fields), GET /rhc/fifo-jobs/{job_key}.
const token = "0x" + "ab".repeat(20);
const trader = "0x" + "cd".repeat(20);
const jobKey = "rfj1_" + "0123456789abcdef".repeat(2);

function mockFetch(t, responses) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url: new URL(String(url)), method: init?.method ?? "GET" });
    const r = responses.shift();
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "content-type": "application/json", ...(r.headers ?? {}) } });
  });
  return calls;
}
const client = () => new RobinhoodClient({ apiKey: "msk_fixture", baseUrl: "https://sdk.invalid/api/v1", maxRetries: 0 });

const fifo = {
  realized_pnl_eth: 1.25, roi: 0.5, cost_basis_matched_eth: 2.5, bought_eth: 2.5, sold_eth: 3.75,
  unmatched_sell_tokens: 0, cost_basis_complete: true, fifo_open_tokens: 0, open_cost_basis_eth: 0,
  sized_trades: 4, unpriced_trades: 0, unsized_trades: 0,
};

test("tokens.intelligence binds GET /rhc/tokens/{address}/intelligence; include array is joined; module statuses pass through", async (t) => {
  const body = {
    contract_version: 1, chain: "robinhood-chain", chain_id: 4663, address: token, address_format: "evm_hex", native_asset: "ETH",
    requested: ["snapshot", "holder_count"], generated_at: "2026-12-04T10:00:00.000Z",
    budget: { cost_used: 3, cost_limit: 8, max_modules: 5, source_reads: 2, module_timeout_ms: 2500, request_deadline_ms: 2700, concurrency: 5 },
    summary: { ready: 1, unverified: 1 },
    modules: {
      snapshot: {
        status: "ready", reason: null, as_of: "2026-12-04T09:59:58.000Z",
        provenance: { source: "/api/v1/rhc/tokens/{address}", chain: "robinhood-chain", upstream_status: 200, cache: "miss" },
        coverage: { kind: "point_in_time", historical_completeness: null }, limitations: [], data: { token_address: token },
      },
      holder_count: {
        status: "unverified", reason: "stale_measurement", as_of: "2026-12-04T09:00:00.000Z",
        provenance: { source: "rhc_token_concentration()", chain: "robinhood-chain", upstream_status: null, cache: "none" },
        coverage: { kind: "point_in_time", historical_completeness: null }, limitations: ["x"], data: { holder_count: 412 },
        stale: { served_from: "persisted_measurement", measured_at: "2026-12-04T09:00:00.000Z", measured_at_basis: "source_as_of",
          age_seconds: 3600, source: "rhc_holder_live_counts.updated_at", refreshing: true, refresh_reason: "module_timeout",
          previous_status: null, previous_reason: null },
      },
    },
  };
  const calls = mockFetch(t, [{ body }, { body }]);
  const c = client();
  const r = await c.tokens.intelligence(token, { include: ["snapshot", "holder_count"] });
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[0].url.pathname, `/api/v1/rhc/tokens/${token}/intelligence`);
  assert.equal(calls[0].url.searchParams.get("include"), "snapshot,holder_count");
  assert.equal(r.chain_id, 4663);
  assert.equal(r.modules.snapshot.status, "ready");
  assert.equal(r.modules.holder_count.status, "unverified");
  assert.equal(r.modules.holder_count.stale.served_from, "persisted_measurement");
  assert.equal(r.budget.cost_limit, 8);
  await c.tokens.intelligence(token, { include: "risk,kol" });
  assert.equal(calls[1].url.searchParams.get("include"), "risk,kol");
});

test("tokens.topTraders respondAsync sends async=true and surfaces fifo_job / async_status; default sends no async", async (t) => {
  const pending = {
    chain: "robinhood", token_address: token,
    traders: [{ trader_eoa: trader, buy_eth: 1, sell_eth: 2, net_eth: 1, trades: 3, last_trade_at: null, avg_trade_mc: null,
      win_rate: null, likely_bot: null, is_known_kol: null, kol_name: null, wallet_net_eth: null, wallet_tokens: null,
      dump_cohorts: null, early_buyer_rank: null, fifo: null, pnl_coverage: "unavailable", cost_basis_evidence: "unknown", holding_evidence: "unknown" }],
    count: 1, limit: 50, offset: 0, has_more: false, ranking_metric: "net_eth_flow", metric: "net_eth = sell - buy", cost_method: "fifo",
    fifo_status: "pending", fifo_source: null, fifo_as_of: null,
    fifo_job: { job_key: jobKey, status: "pending", requested_at: "2026-12-04T10:00:00.000Z", completed_at: null, expires_at: null, retry_after_seconds: 5 },
    async_status: "applied",
  };
  const calls = mockFetch(t, [{ body: pending, headers: { "preference-applied": "respond-async" } }, { body: { ...pending, fifo_status: "timeout", fifo_job: null, async_status: undefined } }]);
  const c = client();
  const r = await c.tokens.topTraders(token, { limit: 50, respondAsync: true });
  assert.equal(calls[0].url.pathname, `/api/v1/rhc/tokens/${token}/top-traders`);
  assert.equal(calls[0].url.searchParams.get("async"), "true");
  assert.equal(calls[0].url.searchParams.get("limit"), "50");
  assert.equal(calls[0].url.searchParams.has("respondAsync"), false);
  assert.equal(r.fifo_status, "pending");
  assert.equal(r.async_status, "applied");
  assert.equal(r.fifo_job.job_key, jobKey);
  assert.equal(r.traders[0].fifo, null); // pending never carries rows
  assert.equal(r.traders[0].cost_basis_evidence, "unknown");
  await c.tokens.topTraders(token);
  assert.equal(calls[1].url.searchParams.has("async"), false);
});

test("tokens.fifoJob binds GET /rhc/fifo-jobs/{job_key}: 202 pending resolves (no rows), ready carries FIFO rows", async (t) => {
  const base = { chain: "robinhood", job_key: jobKey, requested_at: "2026-12-04T10:00:00.000Z", fifo_method_version: 1 };
  const calls = mockFetch(t, [
    { status: 202, headers: { "retry-after": "5" }, body: { ...base, status: "pending", complete: false, completed_at: null, expires_at: null, retry_after_seconds: 5, fifo_as_of: null, traders: [], count: 0 } },
    { body: { ...base, status: "ready", complete: true, completed_at: "2026-12-04T10:00:07.000Z", expires_at: "2026-12-04T10:10:07.000Z", retry_after_seconds: null, fifo_as_of: "2026-12-04T10:00:07.000Z", traders: [{ trader_eoa: trader, fifo }], count: 1 } },
  ]);
  const c = client();
  const p = await c.tokens.fifoJob(jobKey);
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[0].url.pathname, `/api/v1/rhc/fifo-jobs/${jobKey}`);
  assert.equal(p.status, "pending");
  assert.equal(p.complete, false);
  assert.deepEqual(p.traders, []);
  const ready = await c.tokens.fifoJob(jobKey);
  assert.equal(ready.status, "ready");
  assert.equal(ready.complete, true);
  assert.equal(ready.traders[0].fifo.realized_pnl_eth, 1.25);
});

test("tokens.fifoJob 404 fifo_async_not_enabled surfaces as an error, never an empty answer", async (t) => {
  mockFetch(t, [{ status: 404, body: { error: "async FIFO outcome not enabled", code: "fifo_async_not_enabled" } }]);
  await assert.rejects(client().tokens.fifoJob(jobKey), (e) => e.status === 404);
});
