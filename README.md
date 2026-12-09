# robinhood-chain-sdk

[![npm version](https://img.shields.io/npm/v/robinhood-chain-sdk?style=flat-square)](https://www.npmjs.com/package/robinhood-chain-sdk)
[![npm downloads](https://img.shields.io/npm/dm/robinhood-chain-sdk?style=flat-square)](https://www.npmjs.com/package/robinhood-chain-sdk)
[![GitHub stars](https://img.shields.io/github/stars/madeonsol/robinhood-chain-sdk?style=flat-square&logo=github)](https://github.com/madeonsol/robinhood-chain-sdk)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.4+-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen?style=flat-square)](package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE)

> **Robinhood Chain API / SDK — EVM-native on-chain trading intelligence for Robinhood Chain (chain id 4663).** The official, fully-typed, zero-dependency TypeScript client for all 74 endpoints: live KOL trades and coordination, token discovery, batch reads & launch-bundle detection, the Uniswap DEX trade tape, liquidity removals, tokenized equities, 1-minute OHLC candles, deployer reputation with alerts and trajectories, smart-money wallet rankings, and four **push rule engines** (copy-trade, price alerts, KOL coordination, first touches) — served from a self-hosted Robinhood Chain node.

> ⭐ **[Star on GitHub](https://github.com/madeonsol/robinhood-chain-sdk)** · 📂 **[Examples](./examples/)** · 🌐 **[Robinhood Chain](https://madeonsol.com/robinhood)** · 📚 **[API docs](https://madeonsol.com/api-docs)**

Robinhood Chain (RHC) is an **Arbitrum Orbit L2, chain id 4663**. This SDK wraps the MadeOnSol Robinhood Chain API — every field is EVM-native (`token_address` lowercase `0x`, `eth_amount`, `tx_hash`, `block_number`, `net_flow_eth`). It runs in Node.js ≥ 18 and edge runtimes with **zero runtime dependencies** (native `fetch`; the WebSocket stream uses the optional `ws` package on Node < 22 and the platform WebSocket everywhere else).

The KOL→EVM mapping is unique to MadeOnSol: each tracked Solana KOL's Robinhood-Chain wallet is recovered by tracing their Solana→EVM bridge deposits (deBridge / Relay / Mayan / Wormhole), then attributed on-chain to the effective trading account (`tx.from`, or the ERC-4337 userOp sender when the trade was bundled). Robinhood Chain coverage is **bundled into every MadeOnSol tier at no extra cost — same `msk_` API key, same base URL** as the Solana product.

> **New in 0.20.0 (2026-12-09, sell quote, NOT RELEASED yet).** `client.tokens.sellQuote(address, { amount })` binds `GET /rhc/tokens/{address}/sell-quote?amount=<raw>` (contract `sell-quote.v1`). The server answers HTTP 404 `sell_quote_not_released` until the feature is activated; no part of this method is live yet. When active, each venue in `quotes[]` (up to 5) reports `amount_out_raw`: what the seller receives, as an exact integer string in the raw units of `quote_address` (zero address = native ETH), with `quote_decimals`, measured by simulating the venue's own sell call on one pinned block `as_of_block` (`head_block`, `blocks_behind_head`, `age_ms`). `amount_out_eth_estimate` and `amount_out_usd_estimate` are estimates from a price and never change `amount_out_raw`; `estimate_status` says why one is null. A venue that cannot be proven for this exact amount is `status: "refused"` with one closed `reason` (`retryable` tells you whether the same call can succeed seconds later) and every amount null, never 0. `price_semantics: "snapshot_not_guaranteed"`: a quote is not an execution guarantee. `best_pool_by_quote` names the best pool per quote token only. New types: `RhcSellQuoteParams`, `RhcSellQuoteVenue`, `RhcSellQuoteResponse`. Key mode only; tier provisional (PRO+). Additive.

> **New in 0.19.0 (2026-12-09, position watch).** The stream gains the PRO+ `position:warnings` channel (live since 2026-12-09, both chains) with typed frames: `PositionWarningEvent` for `position:warning` and `PositionStatusEvent` for `position:status` (per-source `delivered`, `last_source_event_at`, `replay`, `durable_history`), plus `PositionWarningsFilters`, `PositionWarningType` and one detail type per warning kind. Subscribe with `filters.mints` (Solana) and/or `filters.addresses` (Robinhood Chain); both count toward ONE union per connection, capped PRO 25 / ULTRA 100 / BUSINESS 250 tokens. Each warning has a stable `id` (`pw1:...`, dedupe on it), `type`, `chain`, `token`, `severity` (`high` | `medium` | `low`), `observed_at`, `source` and a per-type `detail`. Warnings emitted today: `bundle_exit` (25 / 50 / 90 / 100 % of the bundle cluster sold), `kol_sell`, `unlock_available`. `liquidity_removed` and `dev_sell` are typed ahead of activation but NOT YET EMITTED (server flags off; ULTRA+ when they ship): handle an unknown `type` without failing. Live only: warnings missed during a disconnect are not replayed (the status frame names each source's durable history). Also typed (contract sync): `RhcCopyTradeSubscription.delivery_7d` (`RhcCopyTradeDelivery7d`: `window_days`, `signals`, `delivered`, `not_delivered_ws_not_connected`, `not_delivered_ws_not_subscribed`, `not_delivered_other`, `last_signal_at`, `last_delivered_at`; `null` = unknown, not zero) on copy-trade rules. Additive, no breaking change.
>
> ```ts
> stream.on("position:warning", (data) => {
>   const w = data as PositionWarningEvent;
>   notify(w.severity, w.type, w.token); // switch on w.type with a default branch
> });
> stream.subscribe({ subId: "positions", channels: ["position:warnings"], filters: { addresses: [address] } });
> ```

> **New in 0.18.0 (contract parity, 2026-12-04).** **New methods:** `client.tokens.intelligence(address, { include })` → `GET /rhc/tokens/{address}/intelligence` (PRO+, include-scoped token intelligence for terminal panels, per-module status); async top traders: `tokens.topTraders(address, { respondAsync: true })` may answer `fifo_status: "pending"` with a `fifo_job`, poll it with `client.tokens.fifoJob(jobKey)` → `GET /rhc/fifo-jobs/{job_key}`. New top-traders fields: `ranking_metric`, `fifo_source`, `fifo_as_of`, `fifo_job`, `async_status`, `async_capacity_reason`, `data_contract` (`RhcTopTradersDataContract`); rows gain `pnl_coverage`, `cost_basis_evidence`, `holding_evidence`. `wallet.pnl(address, { scope: "recent" })` (new optional params) computes from only the most recent trades and returns `scope`, `trades_used`, `trade_cap`, `from` / `to`, `covers_full_window`, `truncated_by`; every PnL answer types `completeness` and `incomplete_reasons` (`RhcPnlIncompleteReason`). **New optional response fields:** `data_contract` (`RhcDataContract`: `assembled_at`, `source_as_of`, writer `ingest_watermark`, `evidence`) on trades, holders and wallet PnL; `exact_integers` marker (`RhcExactIntegersMarker`) on trades and the token snapshot (only with the raw `exact_integers=true` opt-in, which this SDK does not send); `quote` (`RhcTradeQuote`) and `quote_decimals` on `RhcTrade`; `project` (`RhcTokenProject`: socials, description, logo, per-field `sources`, `website_check`) on `tokens.get()`; `gap_fill: "none"` and `open_bucket_start` on candles (a candle at or after `open_bucket_start` is still open); `buy_tax_bps`, `sell_tax_bps` and `taxes` (`RhcTokenTaxes` / `RhcTaxSide`) on `tokens.risk()`, present only once the server enables tax simulation; `bundled_pct_basis`, `strict_bundle_pct_of_supply_now` (always null on Robinhood Chain) and `strict_bundle` (`RhcStrictBundle`) on bundle share; Deployer Hunter v2: leaderboard rows gain `rule_version`, `resolved_launches`, `organic_runners`, `recent_rate`, `lifetime_rate`, `recent_resolved`, `recent_organic`, `recent_results`, `survival_1h_rate`, `survival_sample`, `independent_traders_median`, `manipulation_status`, `manipulation_confidence`, `confidence`, `unsafe_recent_share`, `cohort_7777_share`, `instant_bundled_share`, `history_days`, `coverage`, `computed_at`, `tier_reasons`; the leaderboard response gains `rule_version`, `sort`, `sort_requested`, `sort_note` and `RhcDeployerSort` gains the v2 sorts (`recent_rate`, `lifetime_rate`, `organic_runners`, `resolved_launches`, `survival_1h_rate`, `independent_traders_median`); stats gain `rule_version` and `organic_runner_definition`; alerts gain `deployer_reputation` (`RhcDeployerV2Reputation`) and `token_outcome` (`RhcDeployerTokenOutcome`). Null stays unknown, never zero. **Widened unions** (exhaustive `switch` statements need the new cases): `fifo_status` adds `pending` / `failed`; `RhcLpActiveShareReason` adds `active_liquidity_unknown`. Contract pin re-synced to monorepo contract `3cca59f14acf`.

> **New in 0.17.1.** `RhcLockFamily` includes `"stonkbrokers-vesting"` (StonkBrokers Safety Deposit Box vesting; the API accepts it as a `family` filter since 2026-10-19). `RhcTokenBundleShareResponse` gains `clusters_complete` (true only when every cluster in the window was read; `bundled_pct_of_supply_now` is null when false) and `clusters_limit` (200), served since 2026-10-15. Additive only.

> **New in 0.17.0 (terminal parity, 2026-10-15).** **New methods (all `GET`):** `client.tokens.bundleClusters(address, { window?, min_wallets?, limit?, include_balances? })` → `/rhc/tokens/{address}/bundles` (PRO+): every coordinated buy cluster in a window, the launch bundle AND clusters that enter later, with `phase`, `new_wallets`, `same_tx_groups` and the sell-side `exit` ledger; `client.tokens.bundleShare(address, { window?, min_wallets? })` → `/rhc/tokens/{address}/bundle-share` (PRO+): one figure, `bundled_pct_of_supply_now`, null unless every bundle wallet was read; `client.tokens.kolTrades(address, { limit?, action?, since?, cursor?, kol?, include_balances? })` → `/rhc/tokens/{address}/kol-trades` (BASIC; `include_balances` PRO+, a failed balance read is `unverified`, never 0); `client.kol.scoutLeaderboard({ limit?, scout_tier?, sort?, min_first_touches? })` → `/rhc/kol/scouts/leaderboard` (PRO+); `client.deployerHunter.activity(address, { limit?, since?, types?, cursor? })` → `/rhc/deployer-hunter/{address}/activity` (PRO+, `event_id` joins the `rhc:dev_activity` WS id; transfers and linked wallets are not included). **New opt-ins on existing reads:** `tokens.bundle(address, { include_balances })` (`held_now`, `wallets[].balance_now`), `tokens.buyerQuality(address, { include_balances })` (`dump_cluster_held_now`), `tokens.earlyBuyers(address, { verify_current_balances, include_scout_scores })` (`onchain_balance_verification`, `holding_status` / `holding_reason`, `is_kol` / `scout_score`, `scout_scores_status`, `holder_recon_block`), `tokens.holders(address, { include_wallet_flags, after })` (`wallet_flags`, `wallet_flags_meta`, `next_after`), `deployerHunter.tokens(address, { include_launches_24h })` (`launches_24h`, `count` null unless observed), `kol.wallet(address, { include_performance })` (`performance`) and `kol.leaderboard({ sort: "winrate_7d" | "winrate_30d", min_closed })` (win-rate rows + `scores_meta`). **New response fields:** `liquidity_source` / `liquidity_status` on `tokens.get()` and `tokens.batch()` entries (null liquidity never means zero), `share_of_supply` / `share_of_circulating` + `share_basis` on holders, per-trader `fifo` + `cost_method` / `fifo_status` / `fifo_note` on `tokens.topTraders()`. **Stream:** channel `rhc:token_bundles` (PRO+, `RhcTokenBundlesFilters`) with events `rhc:token_bundle_cluster` (`RhcTokenBundleClusterEvent`) and `rhc:token_bundle_exit` (`RhcTokenBundleExitEvent`). All additive and optional.

> **New in 0.16.0 (stream handshake fix + contract parity).** `RobinhoodStream` no longer opens a second WebSocket (or requests a second stream token) when `connect()` or `subscribe()` is called while the first socket is still connecting; channels requested during the handshake are sent once it opens, and `close()` during the handshake leaves no socket behind. Response types gain the fields the API already serves: `RhcTrade.pair_status` (pool-pair attribution; absent never implies `attributed`), `RhcHoldersResponse.history_coverage` (Transfer-log fold continuity) and `RhcWalletFundingResponse.wallet_coverage`. All additive and optional.

> **New in 0.15.0 (any-wallet copy-trade).** Copy-trade rules can now follow any wallet, KOL or not (server 2026-10-04; KOL membership is enrichment only and copy-trade sources do not use Wallet Tracker quota). `RhcCopyTradeSubscription` gains `source_admission` (`RhcCopyTradeSourceAdmission`: `"any_wallet"` | legacy `"kol_only"`) and `monitoring_reasons`; `operational_state` widens to `RhcCopyTradeOperationalState` (adds `monitoring_pending`, `monitoring_unavailable`, `source_capacity_unavailable`; legacy `no_tracked_sources` / `unknown` kept). `source_wallets_tracked` / `source_wallets_untracked` are deprecated (kept and still filled); `warnings` is only attached under the legacy `kol_only` engine. A widened union: exhaustive `switch` statements over `operational_state` need the new cases.

> **New in 0.14.0 (SDK contract parity, 2026-10-03).** **New method:** `client.wallet.funding(address, { limit?, offset? })` → `GET /rhc/wallet/{address}/funding` (PRO+): shared-funder evidence (`shared_funders[]` with `to_this_wallet` / `connected_wallets` transfers, `coverage`, `status`, `pagination`) plus the additive `direct_funding` block. Raw amounts stay exact strings (`amount_raw`); `relationships` cross-wallet counts are ULTRA+ only and absent for PRO. Evidence of a funding connection, not proof of common ownership; a 503 `funding_data_unavailable` is a data error, not an empty result. **New optional fields:** `attribution` (`RhcAttributionNote`) on `alphaWallets()`, `tokens.topTraders()` and `tokens.flow()`; `zero_cost_share` on alpha-wallet rows; `kol_score` (`RhcKolFeedScore`) on `kol.feed()` trades; the sort=newest/oldest cursor fields (`next_after`, `next_cursor`, `next_since`, `has_more`, `scan`, …) on `tokens.list()`; `from` / `to` / `truncated` / `covered_from` on `tokens.candles()`.

> **New in 0.13.0 (API parity 2026-10-03).** **Verified holdings:** `client.wallet.profile()` gains `holdings` (`RhcHoldingsSummary`, null when the snapshot was unavailable) and `client.wallet.positions()` rows are now `RhcVerifiedOpenPosition` (`current_onchain_balance`, `holding_status`: `HELD` / `PARTIALLY_REDUCED` / `TRANSFERRED_OR_DISPOSED` / `EXTERNAL_INFLOW` / `BALANCE_UNVERIFIED`, `holding_unverified_reason`, held/not-held cost basis) with `summary.holdings`. FIFO-open is a trading position, not a balance: only `holdings.verified_value_eth` counts proven balances. **Copy-trade:** `operational_state` (`eligible` / `no_tracked_sources` / `unknown`, separate from `is_active`), `source_wallets_tracked` / `source_wallets_untracked`, `warnings`. **New methods:** `client.tokens.locksFeed()` → `GET /rhc/tokens/locks`, `client.tokens.locks(address)` → `GET /rhc/tokens/{address}/locks`, `client.tokens.unlocks()` → `GET /rhc/tokens/unlocks` (PRO+; rows carry `provider` identity verified / compatible / unverified, Blockscout `explorer` links, `price_usd`, `seconds_until_end` / `seconds_until_next_unlock`; create-only, withdrawals not tracked; raw amounts are strings), and `client.tokens.earlyBuyers(address)` → `GET /rhc/tokens/{address}/early-buyers` (PRO+, untyped body).

> **New in 0.13.0, continued (API parity 2026-10-03, second pass).** **Pagination:** `client.kol.feed()`, `client.kol.firstTouches()` and `client.deployerHunter.alerts()` accept `cursor` (opaque strict keyset, preferred over the legacy `before`) and return `next_cursor`, `has_more`, `scan` (`FeedScanInfo`, on post-filtered pages) and the free-tier delay fields (`FreeTierDelayMeta`). `kol.feed()` also accepts `exclude_sells`, `min_kol_winrate` (0–1), `strategy`, `token_age_max_min`, `min_mc_usd` / `max_mc_usd` and returns `filtered_by` / `matched_kols`; alert rows carry `liquidity_basis` and the response `liquidity_note`. **Token snapshot:** `RhcTokenDeployer` reputation fields are nullable (null while the deployer is not yet in the reputation view) and gain `identity_status` / `history_status`; `RhcTokenKolActivity` gains `distinct_wallets`, `buy_eth`, `sell_eth`, `participants`, `identity`, `window`, `basis`, `complete` (+ `sample_size` on the fallback sample); `RhcTokenSnapshot` gains `deployer_identity_status`, `price_observed_at`, `price_age_seconds`, `price_is_stale`, `price_updated_at`, `liquidity_basis`, `liquidity_note`, `degraded_fields`. **Buyer quality:** `QualityConfidence` adds `insufficient_data`; breakdown gains `wallets_with_history` / `qualified_win_rate_wallets`; responses carry `cohort_selection` and `coverage.earliest_buyers_caveat`. **Stream token:** `StreamToken.dex_ws_url` (ULTRA / BUSINESS / ENTERPRISE only) plus `usage`, `subscribe_example`, `channels`, `rhc_token_prices`, `named_subscriptions`. **Early buyers:** `client.tokens.earlyBuyers()` is now typed (`RhcEarlyBuyersResponse` / `RhcEarlyBuyer`). Nullability changes on `RhcTokenDeployer` can break strict-null code that read those fields as non-null.

> **New in 0.12.0 — WS Phase 4 stream types.** `rhc:token_candles`, `rhc:token_risk` and `rhc:wallet_scores` channels, event names, payload and filter types (README example).

> **New in 0.11.0 — WS Phase 3 stream types.** `rhc:lp_events` channel, `rhc:lp_event` and unlock-schedule event names, `RhcLpStreamEvent` + filters, `/rhc/lp-events` `action` and depth fields.

> **New in 0.10.0 — named subscriptions: several independent subscriptions per socket.** `subscribe({ subId, channels, filters })`, `updateSubscription(subId, filters)`, `unsubscribe(subId)`, `getSubscriptions()` / `listSubscriptions()`. Each named subscription has its own channels and filters (the server caps the total per connection, default included: PRO 5, ULTRA 10, BUSINESS 20); frames carry `evt.sub_id`; an event matching several subscriptions is delivered once per subscription (dedupe per `(sub_id, id)`). Resume is per subscription with one commit for the connection. The plain `subscribe(channels, filters)` API is unchanged. See "Named subscriptions" in the stream section.

> **Also in 0.10.0 — `rhc:token_prices` and enriched RHC trade payloads (WS Phase 2).** A tenth RHC channel, `rhc:token_prices` (PRO+, address-scoped): subscribe with `filters.addresses` (25 / 100 / 250 per connection on PRO / ULTRA / BUSINESS, rejected above the cap) and receive one `snapshot: true` frame per address, then ticks derived from the RHC trade feed at most once per address per 250 ms, each typed `RhcTokenPriceTick` with `quality` fresh | stale | unreliable and a `quality_reason`; a stale or unreliable price is never delivered as fresh. `rhc:dex_trade` / `rhc:dex_trade_unattributed` frames now carry additive enrichment, typed `RhcDexTradeEvent` / `RhcDexTradeUnattributedEvent`: exact `amount_in_raw` / `amount_out_raw` decimal strings (never floats), `token` + `quote` identity with decimals, `metadata_status`, `price_status` / `price_source` / `price_observed_at`, `mc_status` (why `mc_usd` is null) and `side` / `side_reason`. Every existing field keeps its name.

> **New in 0.9.0 — stream recovery: resume cursor, de-duplication, honest gaps.** The managed stream now tracks the cursor `{ instance, seq, ts }` of the last frame your handlers finished and resumes after it on every reconnect (the v1 `resume` request, with an automatic fallback to `replay_since_seq` / `replay_since_ts` on older servers). Delivery is at-least-once, de-duplicated by event `id`; new lifecycle events `cursor`, `replay`, `gap` (what could not be recovered — a `seq` gap is never loss) and `fatal`. Close codes are handled: 4001 re-fetches the token (bounded), 4002 waits ≥ 60 s instead of looping every second, 4003 stops, 4008 resumes; the backoff resets only after a `subscribed` ack. Every server `warning` frame is emitted (incl. `channels_rejected` / `channels_revoked`). `StreamChannel` / `STREAM_CHANNELS` now list all nine RHC channels (adds `rhc:dex_trades_unattributed`, `rhc:new_tokens`, `rhc:token_locks`); `RhcPriceAlertEvaluation.mode` is `"event_driven" | "polled"` with the new optional `trigger` / `fallback_poll_seconds`. See the stream section's "Recovery" notes.

> **New in 0.8.2 — mutation calls are no longer retried automatically (security fix, SDK-02).** A lost response or transient network error after a `POST`/`PATCH`/`DELETE` (rule create, watchlist change, `stream.rotate()`) used to retry automatically — which could duplicate a rule or rotate a token twice. Mutating calls (including the batch-read POST endpoints) now make exactly one attempt; `GET` retries/backoff (`maxRetries`) are unchanged. If a mutating call fails, check current state before deciding whether to retry by hand. No public API/type changes.
>
> **New in 0.8.1 — stream tokens never expire.** `POST /stream/token` now returns the **same token on every call, forever** (server change of 2026-08-27). `StreamToken.expires_at` is typed `string | null` and `next_refresh_at` `string | null` — both are **always `null`** now and kept only for wire compatibility; the response gained `rotated: boolean` and `lifetime: string`. A token only stops working when the subscription lapses or you replace it with the new `client.stream.getToken({ rotate: true })` (the previous value keeps working for 60 s). The server never rotates on its own and never sends `token_refresh` unless you rotated; a `4001` close means "mint again", never a timer. Preferred handshake auth is `Authorization: Bearer <token>` (`?token=` still works and is masked in access logs); RHC channels ride the same socket and token as Solana. `client.stream.connect()` already fetched a token on every (re)connect and never read `expires_at`, so its behavior is unchanged — only its docs are.

> **New in 0.8.0 — tokenized equities + the rug signal.** Two endpoints that were live on the API but had no SDK binding: `client.tokens.equities(params?)` → `GET /rhc/equities` (**BASIC**, typed `RhcEquitiesResponse` / `RhcEquity`) lists every official Robinhood tokenized stock/ETF (NVDA, SPY, AAPL, …) with live price / MC / liquidity and 24h trades / ETH volume / buyer-seller split. **Identity is the issuer BEACON, never the name** — a token is listed only if its contract is an EIP-1967 beacon proxy on Robinhood's issuer beacon, read from our own node; on ship day there were 20 fake "GameStop • Robinhood Token" contracts and 8 fake NVDAs with the exact official suffix, and none appear here. `client.lpEvents(params?)` → `GET /rhc/lp-events` (**PRO+**, typed `RhcLpEventsResponse` / `RhcLpEvent`) is the liquidity **removals** feed — Uniswap v2/v3 `Burn` + v4 `ModifyLiquidity` with a negative delta on tracked pools, each row enriched with the token, the provider wallet, `provider_is_token_deployer` (the classic rug tell) and `provider_kol_name`. Removals ONLY: adds are not persisted, so an empty page means "no removals seen", never "no liquidity activity" — the `coverage` block says `adds_persisted: false`. Amounts are raw uint256 strings; v4 rows carry `liquidity` only. Filter by `token` / `pool` / `provider` / `dex`, cursor via `next_before`. Data since 2026-08-05.

> **New in 0.7.0 — `holder_growth`: who arrived and who left.** `client.tokens.holders(address)` (typed `RhcHoldersResponse`, new `RhcHolderGrowthWindow`) now returns `holder_growth` on `GET /rhc/tokens/{address}/holders`: `{ "1h", "24h", "7d" }` × `{ cutoff_block, entered, entered_still_holding, exited, net }`. *entered* = addresses whose first `Transfer` of the token landed at-or-after the window's cutoff block (any current balance); *entered_still_holding* = those still non-zero; *exited* = pre-existing holders whose last movement in the window left them at zero; *net* ≈ the change in `holder_count`. Pools and burn addresses are excluded from every count. This exists because RHC balances are folded from ERC-20 Transfer logs on our own node — the fold keeps first-seen and last-moved blocks per address and retains zero-balance rows — so it is a direct read, not an estimate; the Solana census is a point-in-time ledger scan with no history and cannot answer this. A window is `null` (never 0) only when the chain had no ingested trades in it; the whole block is `null` only if the growth read failed. Sanity check from ship day: a token launched that morning showed 593 entered / 560 still holding over 24h, and `holder_count` was exactly 560.

> **New in 0.6.0 — wallet intelligence.** Ten new operations covering the Robinhood Chain wallet surface, which had no SDK binding at all until now: a new `client.wallet` namespace — `profile()`, `pnl()`, `positions()`, `trades()`, `watchlist()`, `track()`, `untrack()`, `relabel()`, `trackedTrades()` and `trackedSummary()`. Everything is **ETH**-denominated, and cost basis is FIFO over a rolling 90-day window — `cost_basis_observable_from` names the date the window opens, so a position opened before it reads as a sell with no matching buy. The profile / PnL / positions trio shares ONE snapshot cache server-side, so calling all three on an address costs roughly one computation rather than three; `cache_hit` says which call paid for it. Watchlist quotas are **per chain** (PRO 50 / ULTRA 250 / BUSINESS 1,000 RHC wallets), independent of your Solana list.

## New in 0.5.0 — stream fixes

No REST changes; everything below is about `client.stream`.

- **Channel names corrected.** `StreamChannel` now lists the six real RHC channels — `rhc:kol_trades`, `rhc:dex_trades` (the DEX firehose, ULTRA+), `rhc:copytrade:signals`, `rhc:price_alert:events`, `rhc:kol:coordination`, `rhc:kol:first_touches`. 0.4.0's `rhc:trades` never existed server-side; the server now accepts it as a deprecated alias of `rhc:dex_trades`, and the literal stays in the union marked `@deprecated` so 0.4.0 code keeps compiling.
- **Event names corrected.** The firehose broadcasts `rhc:dex_trade` — a 0.4.0 `on("rhc:trade", …)` handler never fired, and is now a **compile error** so you find it. `StreamEventName` covers all six channels: `rhc:kol_trade`, `rhc:dex_trade`, `rhc:copytrade:signal`, `rhc:price_alert:dip` / `rhc:price_alert:recovery`, `rhc:kol:coordination`, `rhc:kol:first_touch`.
- **Server warnings surfaced.** The server answers a bad subscribe (typo'd or tier-gated channel) with a `channels_rejected` warning frame — 0.4.0 silently dropped it, so the stream just looked healthy-but-quiet. It now emits a typed `"warning"` lifecycle event (`StreamWarning`: `code`, `rejected`, `valid_channels`, `message`).

## Quick start (10 seconds)

```bash
npm install robinhood-chain-sdk
```

```ts
import { RobinhoodClient } from "robinhood-chain-sdk";

const client = new RobinhoodClient({ apiKey: "msk_..." }); // free key at madeonsol.com/pricing

// Tokens being bought by 2+ tracked KOLs on Robinhood Chain right now
const { tokens } = await client.kol.hotTokens({ window: "1h" });
console.log(tokens[0]?.token_symbol, tokens[0]?.kols_buying, "KOLs, net", tokens[0]?.net_eth, "ETH");
```

Requires **Node.js ≥ 18** (native `fetch`). Works in Cloudflare Workers, Vercel Edge, Bun, and Deno.

## Authentication

Get a free API key at **[madeonsol.com/pricing](https://madeonsol.com/pricing)** — keys start with `msk_`. The same key unlocks both the Solana API and Robinhood Chain.

```ts
const client = new RobinhoodClient({
  apiKey: process.env.MADEONSOL_API_KEY!,
  maxRetries: 2, // optional — GET retries on network errors / 429 / 5xx (default 2)
});
```

## Every endpoint → SDK method

All 74 Robinhood Chain operations the SDK binds live under `https://madeonsol.com/api/v1`. Bearer `msk_` auth on every call. Everything is a `GET` except the two batch reads, the three wallet-watchlist mutations (`track` / `untrack` / `relabel`) and the four rule engines at the bottom, which are full CRUD.

| # | Endpoint | SDK method | Tier |
|---|---|---|---|
| 1 | `GET /rhc/kol/feed` | `client.kol.feed(params?)` | BASIC |
| 2 | `GET /rhc/kol/leaderboard` | `client.kol.leaderboard(params?)` | BASIC |
| 3 | `GET /rhc/kol/hot-tokens` | `client.kol.hotTokens(params?)` | BASIC |
| 4 | `GET /rhc/kol/coordination` | `client.kol.coordination(params?)` | BASIC |
| 5 | `GET /rhc/kol/first-touches` | `client.kol.firstTouches(params?)` | BASIC |
| 6 | `GET /rhc/kol/{wallet}` | `client.kol.wallet(wallet)` | BASIC |
| + | `GET /rhc/kol/scouts/leaderboard` | `client.kol.scoutLeaderboard(params?)` | PRO+ |
| 7 | `GET /rhc/trades` | `client.trades(params?)` | PRO+ |
| 8 | `GET /rhc/tokens` | `client.tokens.list(params?)` | PRO+ |
| 9 | `GET /rhc/tokens/{address}` | `client.tokens.get(address)` | BASIC |
| 10 | `GET /rhc/tokens/{address}/candles` | `client.tokens.candles(address, params?)` | PRO+ |
| 11 | `GET /rhc/tokens/{address}/kol-consensus` | `client.tokens.kolConsensus(address)` | PRO+ |
| 12 | `GET /rhc/tokens/{address}/buyer-quality` | `client.tokens.buyerQuality(address)` | BASIC |
| 13 | `GET /rhc/tokens/{address}/bundle` | `client.tokens.bundle(address)` | BASIC |
| 14 | `GET /rhc/tokens/{address}/top-traders` | `client.tokens.topTraders(address, params?)` | PRO+ |
| 15 | `GET /rhc/tokens/{address}/flow` | `client.tokens.flow(address, window?)` | PRO+ |
| 16 | `GET /rhc/tokens/{address}/peak-history` | `client.tokens.peakHistory(address, params?)` | PRO+ |
| 17 | `GET /rhc/tokens/{address}/risk` | `client.tokens.risk(address)` | PRO+ |
| 18 | `GET /rhc/tokens/{address}/holders` | `client.tokens.holders(address, params?)` | PRO+ |
| + | `GET /rhc/tokens/{address}/kol-trades` | `client.tokens.kolTrades(address, params?)` | BASIC (`include_balances` PRO+) |
| + | `GET /rhc/tokens/{address}/bundles` | `client.tokens.bundleClusters(address, params?)` | PRO+ |
| + | `GET /rhc/tokens/{address}/bundle-share` | `client.tokens.bundleShare(address, params?)` | PRO+ |
| + | `GET /rhc/tokens/{address}/early-buyers` | `client.tokens.earlyBuyers(address, params?)` | PRO+ |
| + | `GET /rhc/tokens/locks` | `client.tokens.locksFeed(params?)` | PRO+ |
| + | `GET /rhc/tokens/{address}/locks` | `client.tokens.locks(address, params?)` | PRO+ |
| + | `GET /rhc/tokens/unlocks` | `client.tokens.unlocks(params?)` | PRO+ |
| 19 | `POST /rhc/token/batch` | `client.tokens.batch(addresses)` — max 50 | BASIC |
| 20 | `POST /rhc/tokens/batch/buyer-quality` | `client.tokens.batchBuyerQuality(addresses)` — **max 20** | BASIC |
| 21 | `GET /rhc/equities` | `client.tokens.equities(params?)` | BASIC |
| 22 | `GET /rhc/lp-events` | `client.lpEvents(params?)` | PRO+ |
| 23 | `GET /rhc/deployer-hunter/leaderboard` | `client.deployerHunter.leaderboard(params?)` | BASIC |
| 24 | `GET /rhc/deployer-hunter/best-tokens` | `client.deployerHunter.bestTokens(params?)` | BASIC |
| 25 | `GET /rhc/deployer-hunter/stats` | `client.deployerHunter.stats()` | BASIC |
| 26 | `GET /rhc/deployer-hunter/alerts` | `client.deployerHunter.alerts(params?)` | BASIC |
| 27 | `GET /rhc/deployer-hunter/recent-bonds` | `client.deployerHunter.recentBonds(params?)` | BASIC |
| 28 | `GET /rhc/deployer-hunter/{address}` | `client.deployerHunter.profile(address)` | BASIC |
| 29 | `GET /rhc/deployer-hunter/{address}/trajectory` | `client.deployerHunter.trajectory(address)` | BASIC |
| 30 | `GET /rhc/deployer-hunter/{address}/tokens` | `client.deployerHunter.tokens(address, params?)` | BASIC |
| 31 | `GET /rhc/deployer-hunter/{address}/history` | `client.deployerHunter.history(address, params?)` | PRO+ |
| + | `GET /rhc/deployer-hunter/{address}/activity` | `client.deployerHunter.activity(address, params?)` | PRO+ |
| 32 | `GET /rhc/alpha-wallets` | `client.alphaWallets(params?)` | PRO+ |
| + | `GET /rhc/wallet/{address}/funding` | `client.wallet.funding(address, params?)` | PRO+ (`direct_funding.*.relationships` ULTRA+) |
| + | `GET /rhc/wallet/{address}` | `client.wallet.profile(address)` | PRO+ |
| + | `GET /rhc/wallet/{address}/pnl` | `client.wallet.pnl(address)` | PRO+ |
| + | `GET /rhc/wallet/{address}/positions` | `client.wallet.positions(address)` | PRO+ |
| + | `GET /rhc/wallet/{address}/trades` | `client.wallet.trades(address, params?)` | PRO+ |
| + | `GET /rhc/wallet-tracker/watchlist` | `client.wallet.watchlist()` | PRO+ |
| + | `POST /rhc/wallet-tracker/watchlist` | `client.wallet.track(params)` | PRO+ |
| + | `DELETE /rhc/wallet-tracker/watchlist/{address}` | `client.wallet.untrack(address)` | PRO+ |
| + | `PATCH /rhc/wallet-tracker/watchlist/{address}` | `client.wallet.relabel(address, label)` | PRO+ |
| + | `GET /rhc/wallet-tracker/trades` | `client.wallet.trackedTrades(params?)` | PRO+ |
| + | `GET /rhc/wallet-tracker/summary` | `client.wallet.trackedSummary(params?)` | PRO+ |
| 33 | `GET /rhc/copytrade/subscriptions` | `client.copyTrade.list()` | PRO+ |
| 34 | `POST /rhc/copytrade/subscriptions` | `client.copyTrade.create(params)` | PRO+ |
| 35 | `GET /rhc/copytrade/subscriptions/{id}` | `client.copyTrade.get(id)` | PRO+ |
| 36 | `PATCH /rhc/copytrade/subscriptions/{id}` | `client.copyTrade.update(id, params)` | PRO+ |
| 37 | `DELETE /rhc/copytrade/subscriptions/{id}` | `client.copyTrade.delete(id)` | PRO+ |
| 38 | `GET /rhc/copytrade/signals` | `client.copyTrade.signals(params?)` | PRO+ |
| 39 | `GET /rhc/price-alerts` | `client.priceAlerts.list()` | PRO+ |
| 40 | `POST /rhc/price-alerts` | `client.priceAlerts.create(params)` | PRO+ |
| 41 | `GET /rhc/price-alerts/{id}` | `client.priceAlerts.get(id)` | PRO+ |
| 42 | `PATCH /rhc/price-alerts/{id}` | `client.priceAlerts.update(id, params)` | PRO+ |
| 43 | `DELETE /rhc/price-alerts/{id}` | `client.priceAlerts.delete(id)` | PRO+ |
| 44 | `GET /rhc/price-alerts/events` | `client.priceAlerts.events(params?)` | PRO+ |
| 45 | `GET /rhc/kol/coordination/alerts` | `client.kol.coordinationAlerts.list()` | PRO+ |
| 46 | `POST /rhc/kol/coordination/alerts` | `client.kol.coordinationAlerts.create(params)` | PRO+ |
| 47 | `GET /rhc/kol/coordination/alerts/{id}` | `client.kol.coordinationAlerts.get(id)` | PRO+ |
| 48 | `PATCH /rhc/kol/coordination/alerts/{id}` | `client.kol.coordinationAlerts.update(id, params)` | PRO+ |
| 49 | `DELETE /rhc/kol/coordination/alerts/{id}` | `client.kol.coordinationAlerts.delete(id)` | PRO+ |
| 50 | `GET /rhc/kol/first-touches/subscriptions` | `client.kol.firstTouchSubscriptions.list()` | ULTRA+ |
| 51 | `POST /rhc/kol/first-touches/subscriptions` | `client.kol.firstTouchSubscriptions.create(params)` | ULTRA+ |
| 52 | `GET /rhc/kol/first-touches/subscriptions/{id}` | `client.kol.firstTouchSubscriptions.get(id)` | ULTRA+ |
| 53 | `PATCH /rhc/kol/first-touches/subscriptions/{id}` | `client.kol.firstTouchSubscriptions.update(id, params)` | ULTRA+ |
| 54 | `DELETE /rhc/kol/first-touches/subscriptions/{id}` | `client.kol.firstTouchSubscriptions.delete(id)` | ULTRA+ |
| + | `POST /stream/token` → WebSocket | `client.stream.connect()` | PRO+ |

## What you can build

- **KOL copy-trading on Robinhood Chain** — stream `client.kol.feed()` / the `rhc:kol_trades` channel and mirror verified-KOL buys, EVM-native. Or stop polling entirely: `client.copyTrade.create()` has the server watch the tape and push you a signal for any wallet you choose, KOL or not.
- **Push instead of poll** — four rule engines (`client.copyTrade`, `client.priceAlerts`, `client.kol.coordinationAlerts`, `client.kol.firstTouchSubscriptions`) deliver over webhook or WebSocket. **Quotas are per chain** — RHC rules never eat your Solana allowance.
- **Consensus scanner** — `client.kol.hotTokens()` surfaces tokens 2+ KOLs are accumulating; `client.kol.coordination()` adds the cohort composition behind it (per-KOL legs, accumulating vs distributing, exit state).
- **Discovery bot** — `client.kol.firstTouches()` gives the globally earliest KOL buy per token, filterable to tokens minutes old.
- **Rug watch** — `client.lpEvents({ token })` is the liquidity-removals feed (removals only, PRO+); flag `provider_is_token_deployer` rows the moment they land.
- **Tokenized-equity screener** — `client.tokens.equities()` ranks every beacon-verified Robinhood stock/ETF token by 24h volume, trades or MC — no name-matching, so the fake NVDA/GameStop contracts never show up.
- **Launch-bundle / rug gate** — `client.tokens.bundle()` flags a same-block early-buyer bundle and how much of supply it still holds; `client.tokens.buyerQuality()` scores the first-20 cohort 0–100 with a dump-cluster ensemble.
- **Portfolio / watchlist refresh** — `client.tokens.batch()` prices up to 50 tokens in one call, `client.tokens.batchBuyerQuality()` scores up to 20.
- **MEV / sandwich analysis** — `client.trades()` gives every Uniswap v2/v3/v4 swap with the effective trading account (`trader_eoa`), `gas_price`, `tx_index`, and `method_selector`.
- **Deployer due-diligence** — `client.deployerHunter.leaderboard()` / `.profile()` / `.trajectory()` / `.tokens()` rank and profile 40k+ RHC deployers; `.stats()` gives the chain-wide denominator.
- **Deployer alert feed** — `client.deployerHunter.alerts()` pushes new deploys and graduations, tradability-filtered by default, with the tier resolved at read time.
- **Smart-money discovery** — `client.alphaWallets()` ranks trader wallets by realized net ETH, win rate, and memecoin share, flagging bot fleets and known KOLs.
- **Charting** — `client.tokens.candles()` returns 1-minute price + market-cap OHLC with buy/sell volume split.

## KOL trade intelligence — `client.kol`

### `client.kol.feed(params?)` — `GET /rhc/kol/feed` (BASIC)

Live buy/sell feed from tracked KOLs' verified Robinhood-Chain wallets, enriched with the token's current/peak MC, deployer tier, and `mc_multiple_since_trade` ("did the call run").

```ts
const { trades, next_before } = await client.kol.feed({
  limit: 50,       // 1–100
  action: "buy",   // "buy" | "sell"
  kol: "0xabc…",   // filter to one KOL's EVM wallet
  min_eth: 0.25,   // minimum trade size in ETH
  // before: next_before,  // cursor — page backwards
});
for (const t of trades) {
  console.log(t.kol_name, "bought", t.token_symbol, `${t.eth_amount} ETH`, `${t.mc_multiple_since_trade}x since`);
}
```

Returns `RhcKolFeedResponse` — `{ chain, trades: RhcKolFeedTrade[], count, data_age_seconds, next_before }`.

### `client.kol.leaderboard(params?)` — `GET /rhc/kol/leaderboard` (BASIC)

KOLs ranked by trade count then net ETH flow over `24h` / `7d` / `30d`. `net_eth` is buy−sell flow (not realized PnL).

```ts
const { leaderboard } = await client.kol.leaderboard({ period: "7d", limit: 25 });
```

### `client.kol.hotTokens(params?)` — `GET /rhc/kol/hot-tokens` (BASIC)

Tokens bought by **2+ distinct KOLs** in the window (`5m`/`15m`/`1h`/`6h`/`24h`) — a consensus signal.

```ts
const { tokens } = await client.kol.hotTokens({ window: "1h" });
```

### `client.kol.coordination(params?)` — `GET /rhc/kol/coordination` (BASIC)

Tokens bought by **`min_kols`+ distinct KOLs** in the window, ranked by KOL count then buy volume. Deeper than `hotTokens()`: each row carries the per-KOL breakdown, `net_eth` (buys − sells in-window), an `accumulating` / `distributing` signal, `exited_count` vs `holders_count`, and `time_to_consensus_sec` (how fast the cohort piled in).

```ts
const { coordination } = await client.kol.coordination({
  period: "24h",      // "1h" | "6h" | "24h" | "7d"
  min_kols: 3,        // 2–50
  limit: 20,          // 1–50
  max_mc_usd: 250_000, // MC at the FIRST KOL buy (unknown entry MC is dropped when a band is set)
});
for (const c of coordination) {
  console.log(c.token_symbol, c.kol_count, "KOLs", c.signal, `${c.net_eth} ETH net`, `${c.holders_count} still holding`);
}
```

RHC has no KOL winrate/strategy tables, so the Solana `avg_winrate_7d` / `coordination_score` fields are intentionally absent.

### `client.kol.firstTouches(params?)` — `GET /rhc/kol/first-touches` (BASIC)

The **globally earliest buy by any tracked KOL** per token — the discovery signal. Each event carries the entry size in ETH, `tx_hash`, `token_age_minutes` at first touch, the MC at entry, and the current + peak MC so you can score how the call aged.

```ts
const { events, next_before } = await client.kol.firstTouches({
  limit: 50,               // 1–100 — clamped to 20 below PRO
  token_age_max_min: 60,   // only tokens under an hour old at first touch
  min_eth: 0.1,
  // since: lastSeen,      // poll forward
  // before: next_before,  // page back
});
```

`first_kol.evm_address` is ULTRA-only; `name` and `twitter_url` are always returned.

### `client.kol.wallet(wallet)` — `GET /rhc/kol/{wallet}` (BASIC)

Aggregate stats over one KOL's last 200 RHC trades plus their 50 most recent.

```ts
const profile = await client.kol.wallet("0xabc…");
console.log(profile.kol_name, profile.stats.net_eth, "ETH net");
```

## DEX trade tape — `client.trades(params?)` — `GET /rhc/trades` (PRO+)

Every Uniswap v2/v3/v4 swap on chain 4663, ~sub-second from execution. Each row carries the effective trading account (`trader_eoa` — `tx.from` normally, or the ERC-4337 userOp sender when the trade was bundled; never the router or the bundler), gas/ordering for MEV work, pool state, and KOL/deployer flags. Cursor via `next_before`.

```ts
const { trades } = await client.trades({
  token: "0xdef…",     // filter to one token
  dex: "uniswap-v3",   // "uniswap-v2" | "uniswap-v3" | "uniswap-v4"
  min_eth: 1,
  limit: 100,
});
for (const t of trades) {
  console.log(t.trader_eoa, t.action, t.eth_amount, "ETH", "gas", t.gas_price, "gwei", t.is_kol ? `(KOL ${t.kol_name})` : "");
}
```

## Liquidity removals — `client.lpEvents(params?)` — `GET /rhc/lp-events` (PRO+)

The rug signal. Uniswap v2/v3 `Burn` and v4 `ModifyLiquidity` with a negative delta on tracked pools, straight from our own node's log subscription — each row enriched with the token, the wallet that pulled (`provider`), `provider_is_token_deployer` (the classic rug shape), deployer tier and KOL name. Cursor via `next_before` (same opaque keyset as `client.trades()`).

```ts
const { events, has_more, next_before, coverage } = await client.lpEvents({ token: "0xdef…", limit: 50 });
for (const ev of events) {
  if (ev.provider_is_token_deployer) console.warn("deployer pulled liquidity:", ev.tx_hash, ev.dex, ev.token_amount_raw);
}
console.log(coverage.events); // ["remove"] — the default request is removals only
```

Since 2026-09-23 `action: "add" | "pool_created" | "all"` opts into liquidity adds (kept 7 days) and pool creations, and every row carries the depth fields `tick_lower` / `tick_upper`, `liquidity_delta`, `in_range`, `active_liquidity_delta`, `active_share` (v3/v4), `share_of_reserves` (v2) and `material` — null where the pool state was unknown and on older rows.

> **Removals ONLY.** Liquidity adds are not persisted (v4 adds share the topic and are dropped at decode; v2/v3 `Mint` is not subscribed), so every row is `event: "remove"` and an empty page means "no removals seen", never "no liquidity activity" — the `coverage` block spells this out. Amounts are **raw uint256 decimal strings** (`liquidity`, `amount0` / `amount1`, plus pre-resolved `token_amount_raw` / `quote_token` / `quote_amount_raw`) — do not `Number()` them; v4 rows carry `liquidity` only because the pool manager emits no token amounts. Filters: `token`, `pool` (v2/v3 address or v4 bytes32 poolId), `provider`, `dex`. Data since 2026-08-05.

## Token intelligence — `client.tokens`

| Method | Endpoint | Tier | Returns |
|---|---|---|---|
| `list(params?)` | `/rhc/tokens` | PRO+ | Live-priced token discovery — MC, liquidity, peak MC + drawdown, launchpad, deployer tier. Sort by `last_trade` / `market_cap` / `liquidity` / `peak_mc`. |
| `equities(params?)` | `/rhc/equities` | BASIC | Every official Robinhood tokenized stock/ETF — **beacon-verified identity**, live price / MC / liquidity, 24h trades / ETH volume / buyers vs sellers. Sort by `volume` / `trades` / `market_cap` / `last_trade` / `symbol`; `symbol` (exact) / `q` (substring) filters. |
| `get(address)` | `/rhc/tokens/{address}` | BASIC | Full snapshot: metadata, price/MC/FDV, peak + drawdown, deployer reputation block, KOL activity, pool inventory. |
| `candles(address, params?)` | `/rhc/tokens/{address}/candles` | PRO+ | 1-minute price + market-cap OHLC, close liquidity, volume with buy/sell split, trade counts. |
| `kolConsensus(address)` | `/rhc/tokens/{address}/kol-consensus` | PRO+ | KOL buyers vs sellers, `kol_exit_rate`, `net_flow_eth`, median entry MC, first touch. ULTRA adds buyer/exited wallet lists. |
| `buyerQuality(address)` | `/rhc/tokens/{address}/buyer-quality` | BASIC | 0–100 first-20 buyer-cohort quality — win-rate, KOL presence, bot-domination, bundle-buyer legs, dump-cluster ensemble. |
| `bundle(address)` | `/rhc/tokens/{address}/bundle` | BASIC | Same-block launch-bundle detection + how much of what the cohort bought it still holds. |
| `batch(addresses)` | `POST /rhc/token/batch` | BASIC | Up to **50** tokens in one call — metadata, price/MC/FDV/liquidity, peak MC, deployer reputation. |
| `batchBuyerQuality(addresses)` | `POST /rhc/tokens/batch/buyer-quality` | BASIC | Up to **20** tokens' early-buyer quality scores in one call. |
| `topTraders(address, params?)` | `/rhc/tokens/{address}/top-traders` | PRO+ | Lifetime per-trader performance on one token, ranked by realized ETH, with win-rate / bot / KOL / dump-cluster enrichment. |
| `fifoJob(jobKey)` | `/rhc/fifo-jobs/{job_key}` | PRO+ | Poll a top-traders FIFO computation queued by `topTraders(address, { respondAsync: true })` (`fifo_status: "pending"`, `fifo_job.job_key`). Only `status: "ready"` carries rows; `pending` (HTTP 202), `failed`, `expired` and `unknown` return `traders: []`, never zeros. 404 `fifo_async_not_enabled` when the async outcome is not enabled for the account. Key mode only. |
| `intelligence(address, { include })` | `/rhc/tokens/{address}/intelligence` | PRO+ | Include-scoped token intelligence for terminal panels: name up to 5 modules (total cost 8) from `snapshot`, `risk`, `buyer_quality`, `holders`, `holder_count`, `flow`, `kol`, `locks`, `top_traders`. Each module has its own `status` (ready / partial_history / unverified / unavailable / timeout), `as_of`, `provenance` and coverage; a module without a real answer has no `data`. One API call. Key mode only. |
| `flow(address, window?)` | `/rhc/tokens/{address}/flow` | PRO+ | Net buy/sell split by trader cohort — who is accumulating and who is distributing. |
| `peakHistory(address, params?)` | `/rhc/tokens/{address}/peak-history` | PRO+ | Peak MC, drawdown, and a running high-water curve. Returns both the recorded and the candle-derived observed peak. |
| `risk(address)` | `/rhc/tokens/{address}/risk` | PRO+ | EVM-native risk computed **live**: proxy upgradeability, mint/pause capability, LP custody, and a live honeypot sell-simulation. |
| `holders(address, params?)` | `/rhc/tokens/{address}/holders` | PRO+ | Exact holder set + concentration, folded from ERC-20 `Transfer` logs and reconciled against on-chain `totalSupply()`, plus `holder_growth` (1h/24h/7d entered / exited / net). |

### Tokenized stocks & ETFs — `equities(params?)` (BASIC)

```ts
const { equities, total_equities, identity } = await client.tokens.equities({ sort: "volume", limit: 20 });
for (const e of equities) {
  console.log(e.symbol, e.name, e.price_usd, "MC", e.market_cap_usd, "24h", e.trades_24h, "trades", e.volume_eth_24h, "ETH", `${e.buyers_24h}b/${e.sellers_24h}s`);
}
const nvda = await client.tokens.equities({ symbol: "NVDA" }); // exact ticker, case-insensitive
console.log(identity.method, identity.issuer_beacon); // "beacon", 0xe10b…151b00
```

> **Identity is the issuer BEACON, never the name.** A token is listed only if its contract is an EIP-1967 beacon proxy on Robinhood's issuer beacon, read from our own node every 10 minutes — `verified` is `true` by construction and `issuer_beacon` says which beacon. Name-matching would have listed 20 fake "GameStop • Robinhood Token" contracts and 8 fake NVDAs on ship day; none appear here. `name` has the "• Robinhood Token" suffix stripped for display; `onchain_name` is the raw ERC-20 name. 24h stats are cached 60 s (`stats_as_of`).

### Who is actually making money — `topTraders(address, params?)` (PRO+)

```ts
const { traders } = await client.tokens.topTraders("0xdef…", { limit: 25 });
for (const t of traders) {
  console.log(t.trader_eoa, t.net_eth, t.win_rate, t.likely_bot ? "(bot)" : "");
}
```

> **`net_eth` is REALIZED flow (`sell − buy`), not PnL.** It does not value a trader's remaining bag, so a wallet that bought and still holds ranks **last**, not first. For FIFO cost-basis PnL use `client.wallet.pnl()`.

### Who is buying vs dumping — `flow(address, window?)` (PRO+)

```ts
const { cohorts } = await client.tokens.flow("0xdef…", "24h");
// net_eth = sell − buy, so POSITIVE means that cohort DISTRIBUTED.
const bots = cohorts.find((c) => c.cohort === "bot");
const smart = cohorts.find((c) => c.cohort === "smart_money");
```

Cohorts are mutually exclusive, assigned by priority: `kol` → `bot` → `dump_cluster` → `early_buyer` → `unprofiled` → `smart_money` → `retail`. `smart_money` is derived (win-rate ≥ 0.5 and net positive), and `unprofiled` is a real answer — that trader simply has not met the reputation thresholds yet.

### How far off the top — `peakHistory(address, params?)` (PRO+)

```ts
const p = await client.tokens.peakHistory("0xdef…", { window: "7d" });
console.log(p.peak.drawdown_from_peak, p.peak.peak_mc_usd_recorded, p.peak.peak_mc_usd_observed);
```

> **Two peaks are returned because they disagree.** `peak_mc_usd_recorded` is the stored high-water mark that deployer runner-rate and the $40K graduation bar key off; it is sampled from write batches, so it can undercount an intra-batch spike. `peak_mc_usd_observed` is the max of 1-minute candle highs — trade-level truth, and always ≥ recorded. Candle history begins 2026-07-15, so check `observed_covers_full_history` before treating the observed figure as a lifetime maximum.

### Can I actually sell this — `risk(address)` (PRO+)

```ts
const r = await client.tokens.risk("0xdef…");
if (r.sellability.sellable === "no") return; // bought-but-cannot-sell
if (r.flags.includes("upgradeable") || r.capabilities.can_mint) { /* treat with care */ }
```

> **This is not the Solana risk model.** EVM has no mint or freeze authority: across 300 random Robinhood Chain tokens only **2.3%** even expose an owner function and **0%** expose `mint` in their own bytecode — so an absent flag is the norm, **not** a safety signal. The signals that discriminate here are proxy upgradeability, LP custody and above all **sellability**, which is simulated at the chain head and never cached, because whether a token can be sold changes the instant an owner flips a setting. Note `owner.model: "none"` (no owner function at all) is a different answer from `"renounced"`.

### Who holds it — `holders(address, params?)` (PRO+)

```ts
const h = await client.tokens.holders("0xdef…", { limit: 50 });
if (!h.verified) console.warn("unverified:", h.unverified_reason);
console.log(h.concentration?.top10_share, h.concentration?.pool_held_pct);
const g = h.holder_growth?.["24h"];
if (g) console.log(`24h: +${g.entered_still_holding} / -${g.exited} → net ${g.net}`);
```

> Balances are folded from ERC-20 `Transfer` logs — **not** derived from trades — and reconciled against on-chain `totalSupply()` at a pinned block. **Check `verified` first**: `false` means the reconstruction is incomplete for that token and `unverified_reason` says why. Concentration **excludes liquidity pools and burn addresses** from the circulating denominator (the largest holder of a token is otherwise its own pool) and reports them separately as `pool_held_pct` / `burned_pct`. `balance` is a raw uint256 returned as a decimal **string** — do not `Number()` it. Holder addresses may be ERC-4337 smart accounts, so `holder_count` is not a headcount of people.
>
> **`holder_growth`** (`RhcHolderGrowthWindow`, keys `"1h"` / `"24h"` / `"7d"` + `note`) reports per window: `entered` (addresses whose first `Transfer` of the token landed at-or-after `cutoff_block`, any current balance), `entered_still_holding` (those still non-zero), `exited` (pre-existing holders whose last `Transfer` in the window left them at zero) and `net` = `entered_still_holding − exited` ≈ Δ `holder_count`. Pools and burns are excluded. A window is `null` only when the chain had no ingested trades in it; the whole object is `null` only if the growth read failed. This is possible because balances are folded from `Transfer` logs with history retained — the Solana census cannot answer it.

```ts
// Launch-bundle + quality gate before buying
const { bundle } = await client.tokens.bundle("0xdef…");
const quality = await client.tokens.buyerQuality("0xdef…");
if (bundle.bundle_kind === "same_block" && (bundle.held_pct_of_supply ?? 0) > 0.2 && !bundle.fully_exited) {
  // bundle still sitting on supply — it can dump
}
if (quality.quality.signal === "negative") { /* skip */ }
```

> **EVM note:** Robinhood Chain is an Arbitrum Orbit L2 with no atomic multi-signer transaction, so a detected bundle is `bundle_kind: "same_block"` (or `"none"`) — there is no `atomic_tx` kind. KOL consensus is denominated in ETH (`net_flow_eth`).

### Batch reads

```ts
// Up to 50 tokens, one round-trip. Set-based server-side, not a fan-out of get().
// Every requested address is echoed back — unknown ones as { found: false } — so
// positions line up with what you sent.
const { tokens, requested, found } = await client.tokens.batch([token1, token2, token3]);
for (const t of tokens) {
  if (t.found) console.log(t.symbol, t.market_cap_usd, t.deployer?.tier);
}

// Early-buyer quality for several tokens. MAX 20 — not the Solana batch cap of 50,
// because each token is a per-token cohort computation (early-buyer scan + bundle
// detection + alpha/cluster joins), so 50 would mean ~200 round-trips behind one
// request. The cap comes back as `max_addresses`. A token that fails to score
// degrades to an entry carrying `error` instead of failing the whole batch.
const { tokens: scored } = await client.tokens.batchBuyerQuality([token1, token2]);
for (const q of scored) {
  if ("error" in q) console.warn(q.token_address, q.error);
  else console.log(q.token_address, q.quality.score, q.quality.signal);
}
```

## Deployer reputation — `client.deployerHunter`

Most RHC launchpads are direct-to-DEX (no bonding curve), so "graduation" is a market-cap milestone: `graduation_rate` = share of a deployer's tokens that reached a **$40K+** peak MC; `runner_rate` = share that reached **$100K+**. `tier` is `elite` / `good` / `neutral` / `spammer`.

> **Tier semantics (migrations 267 + 269).** `elite` / `good` are earned on the **$100K `runner_rate`** *and* require **24h of deployer history** — the $40K bar proved farmable by operators mass-relaunching one ticker across rotating wallets, and a wallet minutes old can hit 5 launches on RHC. `graduation_rate` still means the $40K bar and is still returned everywhere, but it **no longer sets the tier**; `spammer` is the one label that still keys off it. Ranking by `graduation_rate` is ranking on a metric the tier ignores. `stats()` returns the thresholds actually in force.

| Method | Endpoint | Tier | Returns |
|---|---|---|---|
| `leaderboard(params?)` | `/rhc/deployer-hunter/leaderboard` | BASIC | 40k+ deployers ranked over a 5-min-refresh rollup. |
| `profile(address)` | `/rhc/deployer-hunter/{address}` | BASIC | Reputation row + 50 most recent tokens. |
| `trajectory(address)` | `/rhc/deployer-hunter/{address}/trajectory` | BASIC | Getting better or worse — streaks, rolling 10-launch success curve, trend, cadence. |
| `tokens(address, params?)` | `/rhc/deployer-hunter/{address}/tokens` | BASIC | Full paginated launch history with live + peak MC and liquidity. |
| `history(address, params?)` | `/rhc/deployer-hunter/{address}/history` | PRO+ | Deploy history + reputation row, exact `total`, `graduated_pool`. |
| `bestTokens(params?)` | `/rhc/deployer-hunter/best-tokens` | BASIC | Highest-peaking tokens from reputable (elite/good) deployers in a window. |
| `stats()` | `/rhc/deployer-hunter/stats` | BASIC | Chain-wide summary — population per tier, spam share, alert volume, active `tier_rules`. |
| `alerts(params?)` | `/rhc/deployer-hunter/alerts` | BASIC | New-deploy / graduation signal feed, tradability-filtered, read-time tier. |
| `recentBonds(params?)` | `/rhc/deployer-hunter/recent-bonds` | BASIC | Recent $40K graduations, newest peak first. |

```ts
// Leaderboard — 40k+ deployers, 5-min-refresh rollup
const { deployers, has_more } = await client.deployerHunter.leaderboard({
  sort: "runner_rate",   // graduation_rate | runner_rate | tokens_deployed | best_peak_mc_usd | last_deploy_at
  tier: "elite",
  min_tokens: 3,
  limit: 20,
  offset: 0,
});

// One deployer — unknown wallets return 200 with is_deployer:false (not a 404)
const { is_deployer, deployer, recent_tokens } = await client.deployerHunter.profile("0xabc…");
```

### Is this deployer improving? — `trajectory(address)` (BASIC)

Current and longest hit/miss streaks, a rolling 10-launch success rate, best/worst stretches, average days between deploys, and how many launches they burn between a miss and the next hit.

```ts
const { trajectory, success_metric, truncated } = await client.deployerHunter.trajectory("0xabc…");
console.log(trajectory?.trend, trajectory?.current_streak, success_metric);
```

The per-token success event here is the **$40K graduation** (echoed as `success_metric`), deliberately *not* the $100K runner bar that sets tiers — $100K is rare enough that most deployers would return an all-zero curve, and a trajectory needs events to have a shape. Analysis is capped at 500 launches; `truncated` tells you whether the curve is the whole story.

### Launch history — `tokens(address, params?)` (BASIC) and `history(address, params?)` (PRO+)

```ts
// Enumerable launch history with live MC, peak MC and liquidity
const { tokens, total, has_more, sort_scope } = await client.deployerHunter.tokens("0xabc…", {
  limit: 50,             // 1–100
  offset: 0,             // 0–10000
  sort: "first_seen_at", // "first_seen_at" | "peak_mc_usd"
});

// PRO+ — the same history with graduated_pool and an exact total
const hist = await client.deployerHunter.history("0xabc…", { limit: 100, offset: 0 });
```

`sort: "peak_mc_usd"` orders the fetched **page** only (the response echoes `sort_scope: "page"`), because peak MC lives in another table — it is not a global top-tokens ranking. Use `bestTokens()` for that. `profile()` caps `recent_tokens` at 50 and is a point-in-time read; `tokens()` is the enumerable list.

### Best tokens + chain stats

```ts
// What did the deployers worth tracking actually produce?
const { tokens, reputable_deployers, truncated } = await client.deployerHunter.bestTokens({
  period: "7d",  // "24h" | "7d" | "30d" | "all"
  limit: 10,     // 1–50
});

// The denominator for "is this deployer rare?"
const stats = await client.deployerHunter.stats();
console.log(stats.by_tier, stats.spam_token_share, stats.tier_rules.elite, stats.runner_definition);
```

`bestTokens()` is gated on reputation rather than raw peak MC — the unfiltered version is `client.tokens.list({ sort: "peak_mc" })`. When `truncated` is true the top-N was drawn from the 1000 most *recent* launches in the period rather than the whole period.

### Deployer alerts — `alerts(params?)` (BASIC)

New deploys and graduations from tracked deployers, newest first. Poll forward with `since: next_event_at`, page back with `before: next_before`. ULTRA gets the full limit; BASIC/PRO share a 50-alert cap.

```ts
const { alerts, tradability_filter, next_event_at } = await client.deployerHunter.alerts({
  deployer_tier: "elite",     // filters on the RESOLVED tier
  alert_type: "new_deploy",   // "new_deploy" | "graduated"
  priority: "high",           // "high" | "medium"
  min_mc: 10_000,
  limit: 50,
  // include_untradeable: true, // opt out of the liquidity gate
});
for (const a of alerts) {
  console.log(a.token_symbol, a.tier, a.liquidity_usd, a.tier_is_stale ? `(was ${a.tier_at_alert})` : "");
}
```

Two things worth knowing:

- **Tradability is filtered by default.** Alerts on tokens with `liquidity_usd` below **$100** are dropped — unknown liquidity included, since on RHC that usually means a drained pool — because a $45K-MC alert on a $68 pool is not a signal. Pass `include_untradeable: true` for the raw tape; the active setting comes back as `tradability_filter`.
- **`tier` is resolved at read time** from the live reputation view, so an alert can never advertise a reputation the deployer has since lost. The snapshot written when the alert fired is returned as `tier_at_alert`, with `tier_is_stale` flagging drift, and `deployer_tier=` filters on the resolved value so the filter and the payload always agree.

### Recent graduations — `recentBonds(params?)` (BASIC)

```ts
const { tokens, graduation_mc } = await client.deployerHunter.recentBonds({
  deployer_tier: "good",
  min_peak: 100_000, // only raises the $40K floor, never lowers it
  limit: 50,         // 1–200
});
```

On RHC a graduation is the **$40K peak-MC milestone**, not a bonding-curve completion — noxa/pons/clanker launch direct-to-DEX with no curve — so the set is defined purely by peak MC.

## Smart-money wallets — `client.alphaWallets(params?)` — `GET /rhc/alpha-wallets` (PRO+)

The reverse of KOL discovery: rank Robinhood Chain trader wallets by realized on-chain performance. `net_eth` is realized net flow (sell − buy), `win_rate` is the share of tokens taken out profitably, `likely_bot` flags atomic-arb/MM fleets. RHC is dual-natured (launchpad memecoins vs tokenized stocks/stables), so filter with `min_memecoin_share` to isolate memecoin traders.

```ts
const { wallets } = await client.alphaWallets({
  classification: "smart_money", // all | human | bot | smart_money
  identity: "unknown",           // all | known_kol | unknown  (net-new RHC smart money)
  min_memecoin_share: 0.7,
  sort: "net_eth",               // net_eth | win_rate | trades | tokens | buy_eth | memecoin_share | last_trade_at
  limit: 25,
});
```

## Rule engines — push, not polling

Four server-side rule engines watch the Robinhood Chain tape for you and deliver over **webhook**, **WebSocket**, or both. **Every quota is per chain** — configuring RHC rules never consumes your Solana budget, and a full set of Solana rules leaves your RHC capacity untouched. A `webhook_secret` is returned **exactly once** on create (null when `delivery_mode` is `"websocket"`); payloads are signed HMAC-SHA256 over `` `<timestamp>.<body>` `` in the `X-MadeOnSol-Signature` header.

### Copy-trade — `client.copyTrade` (PRO+)

```ts
const { subscription, webhook_secret } = await client.copyTrade.create({
  name: "degen desk",
  source_wallets: ["0xaaa…", "0xbbb…", "0xccc…"], // 1–250, per-tier cap enforced server-side
  min_trade_eth: 0.01,
  only_action: "buy",        // buy | sell | both
  sizing_mode: "fixed",      // fixed | proportional | percent_source
  sizing_amount: 0.05,       // ETH when sizing_mode is "fixed"
  delivery_mode: "websocket",
});

await client.copyTrade.update(subscription.id, { is_active: false });
await client.copyTrade.delete(subscription.id); // fired signals cascade

// Catch-up path for a missed webhook / dropped WS — fires retained 7 days
const since = new Date(Date.now() - 3_600_000).toISOString();
const { signals } = await client.copyTrade.signals({ subscription_id: subscription.id, since });
```

Copy-trade rules can follow **any valid 0x wallet, KOL or not** (server 2026-10-04, `source_admission: "any_wallet"`; on bundled transactions the ERC-4337 userOp sender; KOL membership is enrichment only and copy-trade sources do not use Wallet Tracker quota). Every rule reports `operational_state` (`eligible`, or an infrastructure state — `monitoring_pending` / `monitoring_unavailable` with `monitoring_reasons` / `source_capacity_unavailable`) separately from your `is_active` switch. A source trade must be at most 5 s old by chain time to fire.

Sizes are **ETH, not SOL**, and there is deliberately **no market-cap band** — the RHC trade event carries no market cap, so a band could only be a per-event DB lookup in the hot path of a ~3.3M-trades/day chain. `update()` re-checks the per-tier wallet cap, so a rule cannot be PATCHed past its limit.

### Price alerts — `client.priceAlerts` (PRO+)

```ts
const { alert, evaluation } = await client.priceAlerts.create({
  token_address: "0xdef…", // must already be tracked on RHC with a market cap
  drop_pct: 30,            // 0.01–99.99, measured from the MC captured RIGHT NOW
  recovery_pct: 15,        // omit for a dip-only, terminal alert
  webhook_url: "https://example.com/hook",
});
console.log(evaluation.mode, evaluation.trigger, evaluation.fallback_poll_seconds); // "event_driven", "rhc:dex_trade", { fast: 5, slow: 60 }

const { events } = await client.priceAlerts.events({ alert_id: alert.id, event_type: "dip" });
```

> **RHC price alerts are event-driven, but not sub-second like the Solana ones.** Since 2026-09-15 alerts are evaluated as trades land on the `rhc:dex_trade` feed, with a price-table poll (every 5 s while the feed is degraded or a trade carried no market cap, every 60 s otherwise) and a trade-tape replay after a feed outage as safety nets — latency is a few seconds (the chain trade flush is ~2 s). Every create response spells this out in its `evaluation` block (`mode: "event_driven"`, `trigger`, `fallback_poll_seconds`; `interval_seconds` is kept for compatibility). The baseline MC is captured at creation, so an alert is a delta from the moment you set it; alerts self-expire after 30 days, and only `name`, `delivery_mode`, `webhook_url` and `is_active` are mutable (retuning a threshold mid-flight would make the recorded events uninterpretable).

### KOL coordination rules — `client.kol.coordinationAlerts` (PRO+)

```ts
const { rule, scoring } = await client.kol.coordinationAlerts.create({
  min_kols: 3,          // 2–50 distinct tracked KOL buyers
  window_minutes: 15,   // 1–60 rolling window
  min_score: 40,        // 0–100
  cooldown_min: 30,     // 1–1440 before the same token can fire again
  score_jump_break: 20, // score jump that breaks the cooldown early
  delivery_mode: "websocket",
});
await client.kol.coordinationAlerts.update(rule.id, { min_kols: 4 }); // UUID id
```

> **Coordination scoring is comparable to Solana, but not identical.** The shared v1 scorer runs, `quality` is a real KOL win-rate, and `earliness` is **defaulted** — RHC has no early-entry equivalent. The create response's `scoring` block records which components are real, and every fired signal repeats it in `score_inputs`.

### KOL first-touch subscriptions — `client.kol.firstTouchSubscriptions` (ULTRA+)

```ts
const { subscription } = await client.kol.firstTouchSubscriptions.create({
  name: "early hands",
  filters: {
    min_first_buy_eth: 0.05,
    min_kol_winrate: 0.5,   // win-rate on CLOSED positions
    strategy: "swing",      // scalper | day_trader | swing | inactive | unscored
    min_mc_usd: 10_000,
  },
  delivery_mode: "websocket",
});

// `filters` is a whole-object REPLACE, not a merge — {} clears every filter
await client.kol.firstTouchSubscriptions.update(subscription.id, { filters: {} });
```

> **First-touch filters are not the Solana set.** RHC has no scout score, so `min_scout_tier` and `min_n_touches` do not exist here rather than silently matching nothing; `min_kol_winrate` and `strategy` are the quality gates. Unknown filter keys are rejected with a **400**, not ignored.

## Streaming — `client.stream` (PRO+)

Managed WebSocket with token fetch on every (re)connect, auto-reconnect with backoff, heartbeat liveness, and typed events. Stream tokens **never expire** (since 2026-08-27) — there is no refresh timer; `client.stream.getToken()` returns the same token every call (`expires_at` / `next_refresh_at` are always `null`), and `getToken({ rotate: true })` replaces it (the old one keeps working for 60 s). Fourteen RHC channels:

| Channel | Emits | Tier | Scope |
|---|---|---|---|
| `rhc:kol_trades` | `rhc:kol_trade` | PRO+ | broadcast — the live KOL tape |
| `rhc:dex_trades` | `rhc:dex_trade` | **ULTRA+** | broadcast — the full DEX firehose |
| `rhc:dex_trades_unattributed` | `rhc:dex_trade_unattributed` | **ULTRA+** | broadcast — trades on pools with no single "token" side (e.g. WETH/USDG); subscribe with `rhc:dex_trades` for full coverage |
| `rhc:new_tokens` | `rhc:new_token` | **ULTRA+** | broadcast — a token's symbol/name/decimals resolved for the first time |
| `rhc:copytrade:signals` | `rhc:copytrade:signal` | PRO+ | user-scoped — only **your** rules' fires |
| `rhc:price_alert:events` | `rhc:price_alert:dip`, `rhc:price_alert:recovery` | PRO+ | user-scoped; event-driven off each trade (a few seconds), not sub-second |
| `rhc:kol:coordination` | `rhc:kol:coordination` | PRO+ | user-scoped — only **your** rules' fires |
| `rhc:kol:first_touches` | `rhc:kol:first_touch` | PRO+ | broadcast — ULTRA gates only the first-touch *subscription CRUD*, not this channel |
| `rhc:token_locks` | `rhc:token_lock` (+ `rhc:token_unlock_upcoming`, `rhc:token_unlock_available` with `filters.lifecycle: true`) | PRO+ | broadcast — a token lock / vesting contract created on chain; opt-in unlock-schedule events (claims / cancels are not observable on RHC) |
| `rhc:token_prices` | `rhc:token_price` | PRO+ | **address-scoped** — `filters.addresses` required (25 / 100 / 250 per connection); one `snapshot: true` frame per address, then ≤ 1 tick per address per 250 ms with `quality` fresh / stale / unreliable + reason (`RhcTokenPriceTick`); no `seq` / `id` |
| `rhc:lp_events` | `rhc:lp_event` | **ULTRA+** | broadcast — liquidity `add` / `remove` / `pool_created` on tracked Uniswap v2/v3/v4 pools with `in_range`, `active_share`, `share_of_reserves`, `material` (`RhcLpStreamEvent`); filters `RhcLpEventsFilters`; durable resume |
| `rhc:token_candles` | `rhc:candle_closed`, `rhc:candle_revised` (+ `rhc:candle_update` with `filters.updates: true`) | PRO+ | scoped — live 1-minute candles for `filters.addresses` (`RhcCandleClosedEvent` / `RhcCandleUpdateEvent`); durable resume |
| `rhc:token_risk` | `rhc:risk_verdict_changed` (+ `rhc:risk_verdict` snapshot) | PRO+ | scoped — risk-verdict changes for `filters.addresses` (`RhcRiskVerdictChangedEvent`); score HIGHER = SAFER |
| `rhc:wallet_scores` | `rhc:deployer_tier_changed` | PRO+ | scoped — deployer tier changes for `filters.wallets` (0x deployers, `RhcDeployerTierChangedEvent`) |

**Liquidity events and lock schedule (server 2026-09-23).** `rhc:lp_events` frames carry raw `amount0` / `amount1` strings (null on v4), the position range and, for v3/v4, `in_range` / `active_liquidity_delta` / `active_share` — a share of liquidity at the current price, not of TVL (an out-of-range removal is `active_share: 0`); v2 carries `share_of_reserves`; `material: true` = a removal of ≥ 25 %. When the pool's tick was not known the active fields are `null` with `active_share_reason: "pool_state_unknown"` — never guessed. `provider` is usually the router / position manager. No USD field. On `rhc:token_locks`, `filters.lifecycle: true` adds `rhc:token_unlock_upcoming` (within 24 h) and `rhc:token_unlock_available` (passed within 30 min — **claimable per the schedule, not claimed**; `withdrawals_tracked: false`).

```ts
const lp = client.stream.connect();
lp.subscribe({ subId: "rugs", channels: ["rhc:lp_events"], filters: { actions: ["remove"], material_only: true } });
lp.on("rhc:lp_event", (e: RhcLpStreamEvent) => console.log(e.dex, e.pool, e.action, e.active_share ?? e.share_of_reserves));
```

**Candles, risk verdicts and deployer tiers (server 2026-09-23).** All three are PRO+ and **scoped**: per-connection cap PRO 25 / ULTRA 100 / BUSINESS 250 across named subscriptions; over the cap or without a scope the channel is rejected, never truncated. `rhc:token_candles` (`filters.addresses`, a budget separate from `rhc:token_prices`): `rhc:candle_closed` is the stored 1-minute row (id `candle:robinhood:<address>:<bucket epoch s>`), `rhc:candle_revised` the same row rewritten (`revision` n > 0, id suffix `:r<n>`); `filters.updates: true` adds `rhc:candle_update`, the in-progress minute (≤ 1 per address per second, a state stream: no id, never replayed, no snapshot). `rhc:token_risk` (`filters.addresses`, optional `risk_events`, `risk_snapshot` default `true`): `rhc:risk_verdict_changed` when a sweep recheck stores a different verdict — the change happened somewhere in `(previous_checked_at, checked_at]` — plus one `rhc:risk_verdict` snapshot frame per address (`frame.snapshot === true`); `score` is **higher = safer**, the opposite of Solana's `risk_score`. `rhc:wallet_scores` (`filters.wallets`, 0x deployers, optional `score_events`): `rhc:deployer_tier_changed` after each 5-min refresh ("recomputed at T", not "changed at T").

```ts
const s = client.stream.connect();
s.subscribe({ subId: "candles", channels: ["rhc:token_candles"], filters: { addresses: [TOKEN], updates: true } });
s.subscribe({ subId: "risk", channels: ["rhc:token_risk"], filters: { addresses: [TOKEN] } });
s.subscribe({ subId: "tiers", channels: ["rhc:wallet_scores"], filters: { wallets: [DEPLOYER] } });
s.on("rhc:candle_closed", (c: RhcCandleClosedEvent) => console.log(c.bucket_start, c.open_price_usd, c.close_price_usd, c.volume_usd));
s.on("rhc:risk_verdict_changed", (e: RhcRiskVerdictChangedEvent) => console.log(e.token_address, e.changed, e.before.score, "→", e.after.score));
s.on("rhc:deployer_tier_changed", (e: RhcDeployerTierChangedEvent) => console.log(e.address, e.tier_before, "→", e.tier_after));
```

> **Deprecated:** `rhc:trades` was never a real channel — 0.4.0 subscribers got a `channels_rejected` warning and silence. The server now accepts it as an alias of `rhc:dex_trades` (and acks it under the canonical name), and the SDK keeps the literal marked `@deprecated` so 0.4.0 code compiles. Use `rhc:dex_trades`.

```ts
const stream = client.stream.connect();

stream
  .on("open", () => console.log("connected"))
  .on("rhc:kol_trade", (trade) => console.log("KOL trade", trade))
  .on("rhc:dex_trade", (trade) => console.log("DEX trade", trade))
  // New in 0.5.0 — the server tells you when a channel was refused (typo or
  // tier gate); 0.4.0 dropped this frame and the stream just stayed silent.
  .on("warning", (w) => console.warn("rejected:", w.code, w.rejected, w.valid_channels))
  .on("error", (err) => console.error(err));

stream.subscribe(["rhc:kol_trades", "rhc:dex_trades"]);
// …later
stream.close(); // clean shutdown — short-lived scripts exit promptly
```

On **Node < 22**, install the optional `ws` package (`npm i ws`) for the fastest clean exit; on Node ≥ 22 and in browsers the platform WebSocket is used automatically. You can also inject an implementation via `client.stream.connect({ WebSocketImpl })`.

### Recovery: cursor, resume, de-duplication *(new in 0.9.0)*

The stream client keeps a **resume cursor** `{ instance, seq, ts }` — the position of the last frame your handlers finished — and on every reconnect asks the server to resume after it (`subscribe { …, resume }`).

- **"Processed"** means every handler for that frame returned, or the promise it returned settled. Return a promise from an async handler and the cursor waits for it (and for every earlier frame). A handler that throws or rejects still counts as processed; the error goes to `error`.
- **At-least-once, never exactly-once.** After a reconnect a frame can arrive again. The client drops ids it delivered recently (the last 10,000, option `dedupeSize`); anything you persist should still dedupe on `evt.id`. Replayed frames carry `evt.replayed === true`.
- **Persistence.** The cursor lives in memory. Save `stream.getCursor()` (or on every `cursor` event) and pass it back as `{ resume }` to continue after a process restart. Persist the committed cursor, never `getProgress()`.
- **Committed cursor vs progress.** `getCursor()` is the COMMITTED, safe cursor — persist and resume from this one. `getProgress()` is what has been received and handled (replayed frames included) and is not safe to resume from. Live frames commit as they are handled. Replayed frames never commit: the server replays channel by channel, so only a `replay_end` the server calls complete — or one whose gaps are all final — commits, at the server's `last_seq` / `last_ts`. If a recovery is incomplete, or the socket closes mid-replay, the committed cursor stays at the pre-resume point, and live frames after it are delivered but not committed until a later recovery completes (`isRecoveryIncomplete()`). **Trade-off:** the next reconnect re-requests the unrecovered range from the old cursor, and what arrives twice is dropped by id. Call `acceptGap()` once you have backfilled the range the `gap` event named, or decided to skip it. A gap the server calls final is handled by `onUnrecoverableGap` (below).
- **Gaps: what is known, and who decides.** A `gap` event says which channels the server could not rebuild, the **range that may be incomplete** (`skipped.from` → `skipped.to`, plus `from`), the server's `reason`, whether it is `permanent`, and the bounds the server reported (`limits`, and per-channel `time_basis` / `truncated_at_ts` / `retry_after_ms` under `channels`). Events in that range **may** be missing — the number cannot be known, so it is never stated. Backfill the range from REST if you need certainty.
  - **Transient** (`retryable: true` — `backpressure`, `closed`, `source_busy`, `source_error`, `late_ingest_possible`, `row_cap`): the committed cursor stays put, live frames do not commit, and the client resumes again after the server's `retryAfterMs` (for `row_cap`, from `resumeTsHint`), then on every reconnect. `resumeTsHint` is used only when every incomplete **retryable** channel is `row_cap` (a channel whose gap is final does not block it, and is still reported); otherwise the retry asks from the committed cursor again. The client asks again after the server’s `retryAfterMs` at most `maxResumeRetries` times per connection (default 5; the budget resets on every reconnect); when that budget is spent the gap event says `exhausted: true`, the cursor stays where it is, and the next reconnect resumes again.
  - **Final** (`retryable: false` — `not_reconstructable`, `window_exceeded`, and an older server's `ring_truncated` / `instance_changed`): asking again can never fill it. **The SDK then decides to continue** — that is the client's decision, not your approval — and reports it on the same `gap` event with `advancedPastGap: true`, `source: "auto"` and the range being skipped, *before* the cursor moves. Set `onUnrecoverableGap: "stop"` to keep the cursor instead: the stream stops and emits `fatal` with the gap, and you decide (`acceptGap()` then `connect()` continues; `acceptGap()` reports the same gap with `source: "manual"`).
- **Older servers.** Against a server that does not understand `resume` yet, the client falls back to `replay_since_seq` (same server process) or `replay_since_ts` (the server restarted). That only covers the server's in-memory buffer (minutes), and a restart is reported as a `gap` with `instance_changed`.
- **Close codes.** `4001` → the token is re-fetched and the client reconnects (`maxAuthRetries`, default 3, then `fatal`); `4002` connection limit → `error` plus a wait of at least 60 s (`connectionLimitBackoffMs`) — free a ghost slot with the stream-sessions API; `4003` → `fatal`, the client stops; `4008` slow consumer → reconnect and resume. The backoff resets only when the server acks a subscribe, never on a bare socket open.
- **Warnings.** `warning` fires for every server warning frame, including `channels_rejected` and `channels_revoked` (revoked channels are removed from the subscription so reconnects do not re-request them) (a channel dropped after a plan change). A rejected or revoked channel is silent, so handle it.

```ts
const stream = client.stream.connect({ resume: loadCursor() ?? undefined });
stream.on("*", async (data, evt) => {
  await store.upsert(evt!.id, data); // the cursor advances once this resolves
});
stream.on("cursor", (c) => saveCursor(c));        // { instance, seq, ts }
stream.on("gap", (g) => console.warn("may be missing:", g.reasons, g.skipped)); // g.advancedPastGap: the SDK continued past it
stream.on("fatal", (f) => console.error("stream stopped:", f.code, f.reason));
```

### Named subscriptions *(new in 0.10.0)*

One socket can hold several independent subscriptions, each with its own channels and filters; the server caps the total per connection, the default one included (PRO 5, ULTRA 10, BUSINESS 20). `subscribe(channels, filters)` stays the connection's `"default"` subscription and its wire is unchanged; `subscribe({ subId, channels, filters })` opens a named one (`subId`: 1-64 characters of `A-Z a-z 0-9 _ . -`). A frame delivered under a named subscription carries `evt.sub_id`. **An event that matches several subscriptions is delivered once per matching subscription**, each copy stamped with its `sub_id`: the client dedupes per `(sub_id, id)`, so the same event can legitimately reach a handler twice, under two sub_ids. Filters of one subscription never affect another. `updateSubscription(subId, filters)` REPLACES that subscription's filters (`"default"` addresses the plain one), `unsubscribe(subId)` removes it, `getSubscriptions()` is the local view and `listSubscriptions()` asks the server (`list` / `subscriptions`). Server refusals arrive as `warning` frames carrying the `sub_id` and one of `invalid_sub_id`, `too_many_subscriptions`, `unknown_sub_id`, `invalid_filters`, `channels_rejected`, `channels_revoked`, `replay_in_progress`; a subscription refused as `too_many_subscriptions` or `invalid_sub_id` is dropped locally so reconnects stop re-requesting it. Lifecycle events `updated` and `unsubscribed` surface the server acks.

**Resume with several subscriptions** is per subscription: on every reconnect each subscription is re-sent with the same cursor, the server serves one replay per subscription, one after another (`replay_start` … `replay_end` each carry the `sub_id`; live frames are held until the last one ends), and the cursor commits once ALL of them have ended, at the smallest `last_seq` / `last_ts` across them. The `replay` event lists `subscriptions` and the raw `ends` per subscription; a gap's `channels` entries are keyed `sub_id/channel` for named subscriptions, and an incomplete retryable replay is retried for those subscriptions only. Against an older server that ignores `sub_id`, the client emits `warning` `named_subscriptions_unsupported` once.

```ts
const stream = client.stream.connect();
stream.subscribe({ subId: "kol-buys", channels: ["rhc:kol_trades"], filters: { action: "buy" } });
stream.subscribe({ subId: "firehose", channels: ["rhc:dex_trades"], filters: {} });
stream.on("rhc:kol_trade", (t, evt) => console.log(evt!.sub_id, t)); // "kol-buys"
stream.updateSubscription("kol-buys", { action: "buy" });
console.log(await stream.listSubscriptions()); // [{ subId, channels, filters }, …]
stream.unsubscribe("firehose");
```

## Error handling

Every method throws `RobinhoodError` on a non-2xx response, with `.status`, `.body`, `.message`, and `.requestId` (the API's `_rid` — include it when reporting issues). GET requests retry network failures, rate-limits (`429`) and transient server errors (`5xx`) up to `maxRetries`, with exponential backoff and `Retry-After` / `X-RateLimit-Reset` hints.

POST, PATCH and DELETE requests have **no automatic retries**, regardless of `maxRetries`. This includes rule creation, updates/deletion, wallet tracking, stream-token retrieval/rotation, and the two POST-based batch reads. A network failure or server error may arrive **after the server applied a change**. Inspect the current rule, watchlist or token state before deciding whether to issue another mutation; do not wrap creates or rotations in a blind retry loop. This client policy prevents automatic replay, but does not provide server-side idempotency or exactly-once execution.

```ts
import { RobinhoodError } from "robinhood-chain-sdk";

try {
  await client.trades({ limit: 100 }); // PRO+
} catch (err) {
  if (err instanceof RobinhoodError) {
    if (err.status === 403) console.error("Upgrade required:", err.message);
    else console.error(err.status, err.requestId, err.message);
  }
}
```

## Types & constants

Fully-typed responses and params for all 74 endpoints are exported (`RhcKolFeedResponse`, `RhcKolCoordinationResponse`, `RhcKolFirstTouchesResponse`, `RhcTradesResponse`, `RhcTokenSnapshot`, `RhcTokenBatchResponse`, `RhcBatchBuyerQualityResponse`, `RhcBundleResponse`, `RhcTopTradersResponse`, `RhcFlowResponse`, `RhcPeakHistoryResponse`, `RhcRiskResponse`, `RhcHoldersResponse`, `RhcHolderGrowthWindow`, `RhcEquitiesResponse`, `RhcEquity`, `RhcLpEventsResponse`, `RhcLpEvent`, `RhcDeployerTrajectoryResponse`, `RhcDeployerTokensResponse`, `RhcDeployerHistoryResponse`, `RhcBestTokensResponse`, `RhcDeployerStatsResponse`, `RhcDeployerAlertsResponse`, `RhcRecentBondsResponse`, `RhcAlphaWalletsResponse`, plus the rule engines: `RhcCopyTradeSubscription`, `RhcCopyTradeCreateParams`, `RhcCopyTradeSignal`, `RhcPriceAlert`, `RhcPriceAlertEvaluation`, `RhcPriceAlertEvent`, `RhcCoordinationAlertRule`, `RhcCoordinationAlertScoring`, `RhcFirstTouchSubscription`, `RhcFirstTouchFilters`, `RhcDeletedResponse`, …), plus shared types (`DeployerTier`, `TradeAction`, `UniswapVersion`, `DeliveryMode`, `RhcBundleKind`, `RhcAlertType`, `RhcAlertPriority`, `RhcCoordinationSignal`) and the `CHAIN_ID` constant (`4663`).

## Links

- **Robinhood Chain** — [madeonsol.com/robinhood](https://madeonsol.com/robinhood)
- **Pricing & free API key** — [madeonsol.com/pricing](https://madeonsol.com/pricing) (Robinhood Chain bundled into every tier)
- **API docs** — [madeonsol.com/api-docs](https://madeonsol.com/api-docs)
- **npm** — [robinhood-chain-sdk](https://www.npmjs.com/package/robinhood-chain-sdk)
- **GitHub** — [madeonsol/robinhood-chain-sdk](https://github.com/madeonsol/robinhood-chain-sdk)

## License

MIT © MadeOnSol
