import assert from "node:assert/strict";
import { test } from "node:test";
import { RobinhoodClient } from "../dist/index.js";

// GET /rhc/tokens/{address}/sell-quote (contract sell-quote.v1). Not released yet: the server answers
// 404 sell_quote_not_released until SELL_QUOTE_API is activated.
const token = "0x" + "ab".repeat(20);

test("tokens.sellQuote binds GET /rhc/tokens/{address}/sell-quote with the raw amount; refusal passes through", async (t) => {
  const calls = [];
  const body = {
    contract: "sell-quote.v1", chain: "robinhood", address: token, status: "refused", reason: "no_known_pool",
    reason_detail: null, retryable: false, amount_in_raw: "1000000000000000000", token_decimals: 18,
    price_semantics: "snapshot_not_guaranteed", best_pool_by_quote: {}, quotes: [],
  };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url: new URL(String(url)), method: init?.method ?? "GET" });
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
  const c = new RobinhoodClient({ apiKey: "msk_fixture", baseUrl: "https://sdk.invalid/api/v1", maxRetries: 0 });
  const r = await c.tokens.sellQuote(token, { amount: "1000000000000000000" });
  assert.deepEqual(r, body);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[0].url.pathname, `/api/v1/rhc/tokens/${token}/sell-quote`);
  assert.equal(calls[0].url.search, "?amount=1000000000000000000");
});
