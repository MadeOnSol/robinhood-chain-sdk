// Type-level fixtures for the fields bound in 0.18.0 (contract 3cca59f14acf).
// Compiled by `npm test` (tsc -p test/types); each type gets a present case,
// an ABSENT case (optional keys left out) and a NULL case where the contract
// marks the value nullable. `@ts-expect-error` lines pin the strictness.
import type {
  RhcDataContract, RhcExactIntegersMarker, RhcTradeQuote, RhcTrade, RhcTradesResponse,
  RhcTokenProject, RhcCandlesResponse, RhcTokenTaxes, RhcTaxSide, RhcRiskResponse,
  RhcTopTradersDataContract, RhcStrictBundle, RhcTokenBundleShareResponse,
  RhcDeployerLeaderboardRow, RhcDeployerLeaderboardResponse, RhcDeployerStatsResponse,
  RhcDeployerAlert, RhcDeployerV2Reputation, RhcDeployerTokenOutcome,
  RhcWalletPnlResponse, RhcWalletPnlParams, RhcLpActiveShareReason, RhcDeployerSort,
} from "robinhood-chain-sdk";

const dc: RhcDataContract = {
  version: "rhc-trades.v1", assembled_at: "2026-12-04T10:00:00Z", source_as_of: null, source_as_of_evidence: "unknown",
  source_cursor: null, ingest_watermark: { source: "signal_recovery_checkpoints", position: 1, position_unit: "block", position_time: null,
    recorded_at: null, recorded_age_seconds: null, fresh_within_seconds: 30, writer_state: { head_block: null, lag_blocks: null, binding: null } },
  ingest_watermark_status: "measured", ingest_watermark_evidence: "verified", method: { name: "rhc_trades", version: null },
  coverage: {}, evidence: { rows: "verified", completeness: "inferred" },
};
const dcAbsent: RhcDataContract = {};
// @ts-expect-error evidence values are the closed vocabulary
const dcBad: RhcDataContract = { evidence: { rows: "maybe" } };

const marker: RhcExactIntegersMarker = { applied: true, fields: ["trades[].liquidity"], unavailable: 0 };
// @ts-expect-error applied is the literal true
const markerBad: RhcExactIntegersMarker = { applied: false, fields: [], unavailable: 0 };

const q: RhcTradeQuote = { address: "0x" + "11".repeat(20), symbol: null, decimals: null };
const quoteNull: RhcTrade["quote"] = null;
const quoteAbsent: Pick<RhcTrade, "quote" | "quote_decimals"> = {};
const tradesResp: Pick<RhcTradesResponse, "data_contract" | "exact_integers"> = { data_contract: dc, exact_integers: marker };
const tradesRespAbsent: Pick<RhcTradesResponse, "data_contract" | "exact_integers"> = {};

const project: RhcTokenProject = {
  name: null, website: "https://x.invalid", sources: { website: { source: "dexscreener", path: "website", observed_at: null } },
  metadata: null, additional_documents: [{ source: "ipfs://x", metadata: null, truncated: true }],
  website_check: { status: "not_checked" },
};
const projectAbsent: RhcTokenProject = {};

const candles: Pick<RhcCandlesResponse, "gap_fill" | "open_bucket_start"> = { gap_fill: "none", open_bucket_start: "2026-12-04T10:00:00Z" };
// @ts-expect-error gap_fill is only "none"
const candlesBad: Pick<RhcCandlesResponse, "gap_fill"> = { gap_fill: "forward" };

const side: RhcTaxSide = {
  status: "unknown", tax_bps: null, basis: null, declared: null, conflict: null, amount_in_raw: null,
  amount_received_raw: null, estimated_weth_raw: null, route_fee_bps: null, route_fee_source: null, reason: "no_route",
};
const taxes: RhcTokenTaxes = { status: "unknown", buy_tax_bps: null, sell_tax_bps: null, venue: null, pool: null, block: null,
  method: "eth_simulateV1_router_swap", buy: side, sell: { ...side, wallet_scope: "synthetic_fresh_wallet" }, reason: null };
// @ts-expect-error every side key is required by the contract
const sideMissing: RhcTaxSide = { status: "unknown" };
const risk: Pick<RhcRiskResponse, "buy_tax_bps" | "sell_tax_bps" | "taxes"> = { buy_tax_bps: null, sell_tax_bps: 10000, taxes };
const riskAbsent: Pick<RhcRiskResponse, "buy_tax_bps" | "sell_tax_bps" | "taxes"> = {};

const ttdc: RhcTopTradersDataContract = { version: "rhc-top-traders.v1", source_as_of: null, ranking: { method: "net_eth_flow", source_cursor: null },
  coverage: { attributed_only: true, attribution_complete_from: null }, holdings: { evidence: "unknown" } };

const strict: RhcStrictBundle = { status: "not_supported", complete: false, incomplete_reason: "not_supported_on_chain", evidence: null, funding_context: null };
const share: Pick<RhcTokenBundleShareResponse, "bundled_pct_basis" | "strict_bundle" | "strict_bundle_pct_of_supply_now"> =
  { bundled_pct_basis: "same_block_heuristic", strict_bundle: strict, strict_bundle_pct_of_supply_now: null };
const shareAbsent: Pick<RhcTokenBundleShareResponse, "bundled_pct_basis" | "strict_bundle" | "strict_bundle_pct_of_supply_now"> = {};

const v1Row: RhcDeployerLeaderboardRow = { deployer_address: "0x1", tokens_deployed: 3, graduated: 0, graduation_rate: 0, runners: 0,
  runner_rate: 0, best_peak_mc_usd: null, launchpads: [], first_deploy_at: null, last_deploy_at: null, tier: "neutral" };
const v2Row: RhcDeployerLeaderboardRow = { ...v1Row, rule_version: "v2.0", resolved_launches: 4, organic_runners: 1, recent_rate: 0.25,
  recent_results: [{ token: "0x2", organic: null, peak_mc_usd: null, survived_1h: null }], manipulation_status: null,
  manipulation_confidence: null, tier_reasons: null, coverage: null, cohort_7777_share: null, instant_bundled_share: null, history_days: 2.5 };
const lb: Pick<RhcDeployerLeaderboardResponse, "sort" | "sort_requested" | "sort_note"> = { sort: "recent_rate", sort_requested: "runner_rate", sort_note: "mapped" };
const sort: RhcDeployerSort = "independent_traders_median";
const stats: Pick<RhcDeployerStatsResponse, "organic_runner_definition" | "rule_version"> = {};

const rep2: RhcDeployerV2Reputation = { tier: "good", rule_version: null, confidence: null, manipulation_status: "none" };
const outcome: RhcDeployerTokenOutcome = { resolved: null, risk_status: null, manipulation_flags: [], confidence: "low" };
const alertV2: Pick<RhcDeployerAlert, "deployer_reputation" | "token_outcome"> = { deployer_reputation: rep2, token_outcome: outcome };
const alertNull: Pick<RhcDeployerAlert, "deployer_reputation" | "token_outcome"> = { deployer_reputation: null, token_outcome: null };
const alertV1: Pick<RhcDeployerAlert, "deployer_reputation" | "token_outcome"> = {};

const pnlParams: RhcWalletPnlParams = { scope: "recent" };
const pnlRecent: Pick<RhcWalletPnlResponse, "scope" | "trades_used" | "trade_cap" | "covers_full_window" | "truncated_by" | "incomplete_reasons" | "data_contract" | "completeness"> =
  { scope: "recent_trades", trades_used: 10000, trade_cap: 10000, covers_full_window: false, truncated_by: "trade_cap", incomplete_reasons: ["scope_recent"], data_contract: dcAbsent, completeness: "incomplete" };
const pnlNull: Pick<RhcWalletPnlResponse, "truncated_by" | "from" | "to"> = { truncated_by: null, from: null, to: null };
const pnlFull: Pick<RhcWalletPnlResponse, "scope" | "trade_cap"> = {};
// @ts-expect-error unknown incomplete reason
const pnlBad: Pick<RhcWalletPnlResponse, "incomplete_reasons"> = { incomplete_reasons: ["other"] };
const lpReason: RhcLpActiveShareReason = "active_liquidity_unknown";

export const fixtures = [dc, dcAbsent, dcBad, marker, markerBad, q, quoteNull, quoteAbsent, tradesResp, tradesRespAbsent, project, projectAbsent,
  candles, candlesBad, taxes, sideMissing, risk, riskAbsent, ttdc, share, shareAbsent, v2Row, lb, sort, stats, alertV2, alertNull, alertV1,
  pnlParams, pnlRecent, pnlNull, pnlFull, pnlBad, lpReason];
