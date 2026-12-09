// ─────────────────────────────────────────────────────────────────────────────
// robinhood-chain-sdk
// Official TypeScript SDK for the Robinhood Chain (chain id 4663) API.
// EVM-native on-chain trading intelligence — 0x addresses, eth_amount, tx_hash.
// Zero dependencies — uses native fetch (Node ≥ 18).
// ─────────────────────────────────────────────────────────────────────────────

import { RobinhoodStream } from "./stream.js";
import type { StreamClientOptions } from "./stream.js";
import { VERSION } from "./version.js";

export { RobinhoodStream, STREAM_CHANNELS } from "./stream.js";
export type {
  StreamClientOptions,
  StreamChannel,
  StreamEventName,
  StreamEvent,
  StreamLifecycleEvent,
  StreamWarning,
  StreamCursor,
  StreamReplayResult,
  StreamGap,
  StreamFatal,
  StreamSubscription,
  StreamSubscribeOptions,
  StreamTokenLike,
} from "./stream.js";

/** Robinhood Chain — Arbitrum Orbit L2, chain id 4663. */
export const CHAIN_ID = 4663;

const BASE_URL = "https://madeonsol.com/api/v1";

// ─── Error ───────────────────────────────────────────────────────────────────

/** Thrown for any non-2xx API response (and exhausted network retries). */
export class RobinhoodError extends Error {
  readonly status: number;
  readonly body: unknown;
  /** The API request id (`_rid`), when the error body carried one. Include it when reporting issues. */
  readonly requestId: string | null;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = "RobinhoodError";
    this.status = status;
    this.body = body;
    const rid =
      body && typeof body === "object" && typeof (body as Record<string, unknown>)._rid === "string"
        ? ((body as Record<string, unknown>)._rid as string)
        : null;
    this.requestId = rid;
  }
}

// ─── Shared primitives ───────────────────────────────────────────────────────

/** All Robinhood Chain responses echo `chain: "robinhood"`. */
export type Chain = "robinhood";
export type TradeAction = "buy" | "sell";
/** Deployer reputation tier on Robinhood Chain. */
export type DeployerTier = "elite" | "good" | "neutral" | "spammer";
/** Uniswap DEX version on Robinhood Chain. */
export type UniswapVersion = "uniswap-v2" | "uniswap-v3" | "uniswap-v4";

/** Free (BASIC) tier 5-minute delay metadata — present only on delayed feed responses. */
export interface FreeTierDelayMeta {
  /** e.g. "5m" */
  delay?: string;
  delay_seconds?: number;
  /** The delayed cutoff the page was served at. */
  as_of?: string;
  delay_note?: string;
  /** Pricing URL. */
  upgrade?: string;
}

/**
 * Interim attribution disclosure on wallet-level aggregates (alpha wallets,
 * top traders, cohort flow): figures come from attributed trades only, and
 * `trader_eoa` was written reliably only from 2026-07-18, so earlier history
 * is not reflected. The server removes it once the backfill lands.
 */
export interface RhcAttributionNote {
  attribution_complete_from: string;
  note: string;
}

/** Present when a filter was applied after the candidate fetch. `scan_truncated: true` means more matches MAY exist past `next_cursor`. */
export interface FeedScanInfo {
  post_filtered: boolean;
  scanned: number;
  scan_truncated: boolean;
  scan_budget: number;
}

// ─── KOL feed (/rhc/kol/feed) ────────────────────────────────────────────────

export interface RhcKolFeedParams {
  /** Number of trades to return (1–100). Default: 50. */
  limit?: number;
  /** LEGACY cursor — trades strictly older than this ISO 8601 timestamp (skips same-timestamp rows). Prefer `cursor`. */
  before?: string;
  /** PREFERRED pagination: `next_cursor` from the previous page — opaque strict (traded_at, id) keyset. Cannot be combined with `before`. */
  cursor?: string;
  /** Filter by trade direction. */
  action?: TradeAction;
  /** Filter to a single KOL by their EVM wallet address (0x, 40 hex). */
  kol?: string;
  /** Minimum trade size in ETH. */
  min_eth?: number;
  /** Exclude sell-side trades. */
  exclude_sells?: boolean;
  /** Minimum KOL win rate, 0–1 (closed positions only; unscored KOLs are dropped, so 0 is not a no-op). */
  min_kol_winrate?: number;
  /** Hold-time bucket (not Solana's strategy tag). */
  strategy?: "scalper" | "day_trader" | "swing" | "inactive" | "unscored";
  /** Max token age in minutes at trade time (1–43200). */
  token_age_max_min?: number;
  /** Lower bound on market cap at trade (USD). */
  min_mc_usd?: number;
  /** Upper bound on market cap at trade (USD). */
  max_mc_usd?: number;
}

/** One KOL trade row from `/rhc/kol/feed`. */
export interface RhcKolFeedTrade {
  /** The KOL's Robinhood-Chain wallet (0x). */
  evm_address: string;
  kol_name: string | null;
  kol_twitter: string | null;
  token_address: string;
  token_symbol: string | null;
  token_name: string | null;
  /** pons | flap | clanker | hood.fun | virtuals | null. */
  launchpad: string | null;
  is_graduated: boolean | null;
  /** Reputation tier of the token's deployer. */
  deployer_tier: DeployerTier | null;
  /** Token age at request time (first-seen → now), minutes. */
  token_age_minutes: number | null;
  action: TradeAction;
  /** Trade size in ETH. */
  eth_amount: number | null;
  token_amount: number | null;
  price_usd_at_trade: number | null;
  /** Token market cap when the KOL traded. */
  market_cap_usd_at_trade: number | null;
  /** Token market cap now. */
  current_mc_usd: number | null;
  /** All-time-high market cap observed since ingestion. */
  peak_mc_usd: number | null;
  liquidity_usd: number | null;
  /** current_mc_usd ÷ market_cap_usd_at_trade — how far the token ran after the KOL's trade. */
  mc_multiple_since_trade: number | null;
  /** uniswap-v2/v3/v4 or the launchpad name for curve trades. */
  dex: string;
  pool: string | null;
  tx_hash: string;
  block_number: number;
  traded_at: string;
  /** The KOL's row in mv_rhc_kol_scores. `null` = no row yet (too few closed positions), never "not looked up". */
  kol_score?: RhcKolFeedScore | null;
}

/** KOL score snapshot attached to each `/rhc/kol/feed` trade. */
export interface RhcKolFeedScore {
  /** 0–1, CLOSED positions only (sold ≥ 90 % of bought). */
  winrate_7d: number | null;
  winrate_30d: number | null;
  /** Hold-time bucket: scalper | day_trader | swing | inactive | unscored. */
  strategy: string | null;
  closed_positions_30d: number | null;
}

export interface RhcKolFeedResponse extends FreeTierDelayMeta {
  chain: Chain;
  trades: RhcKolFeedTrade[];
  count: number;
  /** Echo of the score filters. */
  filtered_by?: { min_kol_winrate: number | null; strategy: string | null };
  /** KOLs that passed the score filters; null when none were set. */
  matched_kols?: number | null;
  /** Age of the newest row, seconds. */
  data_age_seconds?: number | null;
  /** LEGACY strict timestamp cursor — pass as `before`. Prefer `next_cursor`. */
  next_before: string | null;
  /** Pass as `cursor` for the next (older) page; null at the end. */
  next_cursor?: string | null;
  /** false only when the candidate feed is exhausted. */
  has_more?: boolean;
  /** Present when a filter was applied after the candidate fetch. */
  scan?: FeedScanInfo;
  _rid?: string;
}

// ─── KOL leaderboard (/rhc/kol/leaderboard) ──────────────────────────────────

export type RhcKolPeriod = "24h" | "7d" | "30d";

export interface RhcKolLeaderboardParams {
  /** Rolling window (activity ranking only). Default: "24h". */
  period?: RhcKolPeriod;
  /** Max results (1–100). Default: 50. */
  limit?: number;
  /**
   * `trades` (default, BASIC) = activity ranking. `winrate_7d` / `winrate_30d`
   * (PRO+) rank KOLs by FIFO win rate (share of fully closed positions with
   * positive realized PnL) from precomputed scores.
   */
  sort?: "trades" | "winrate_7d" | "winrate_30d";
  /** Win-rate sorts only: minimum fully closed positions in the window (1–100). Default: 3. */
  min_closed?: number;
}

/** RHC KOL hold-time strategy bucket (scalper under 30 min, day_trader under 6 h, swing_trader under 24 h, else hodler). */
export type RhcKolStrategyTag = "scalper" | "day_trader" | "swing_trader" | "hodler";

export interface RhcKolLeaderboardRow {
  kol_name: string | null;
  kol_twitter: string | null;
  trades: number;
  buys: number;
  sells: number;
  /** Total ETH bought in the window. */
  buy_eth: number;
  /** Total ETH sold in the window. */
  sell_eth: number;
  /** buy_eth − sell_eth (flow, not realized PnL). */
  net_eth: number;
  /** Distinct tokens traded in the window. */
  tokens_traded: number;
  last_trade_at: string;
  /*
   * Win-rate sorts only (sort "winrate_7d" | "winrate_30d"). With those sorts the
   * activity fields above are not returned; rows carry the fields below instead.
   * Same numbers as `kol.wallet(address, { include_performance: true })`.
   */
  /** Win-rate sorts only. */
  evm_address?: string;
  /** Win-rate sorts only. `partial` = wallet over the 50,000-trade analysis cap. */
  status?: "available" | "partial";
  /** Percent (0–100) of fully closed positions in the last 7 days with positive realized PnL. null = none closed. */
  winrate_7d?: number | null;
  winrate_30d?: number | null;
  closed_positions_7d?: number;
  closed_positions_30d?: number;
  /** FIFO realized PnL in ETH over the window. */
  pnl_7d_eth?: number | null;
  pnl_30d_eth?: number | null;
  median_hold_minutes_30d?: number | null;
  auto_strategy_tag?: RhcKolStrategyTag | null;
  /** Fingerprint of the FIFO wallet snapshot (same as `/rhc/wallet/{address}/pnl`). */
  data_fingerprint?: string | null;
  computed_at?: string;
}

export interface RhcKolLeaderboardResponse {
  chain: Chain;
  /** Activity ranking (the default sort). */
  period: RhcKolPeriod;
  leaderboard: RhcKolLeaderboardRow[];
  count: number;
  /** Win-rate sorts only. */
  sort?: "winrate_7d" | "winrate_30d";
  /** Win-rate sorts only: the applied minimum of fully closed positions. */
  min_closed?: number;
  /** Win-rate sorts only: where the scores come from and how fresh a ranked score must be. */
  scores_meta?: { source: string; fresh_within_minutes: number; definition: string };
  _rid?: string;
}

// ─── Scout KOL leaderboard (/rhc/kol/scouts/leaderboard) ─────────────────────

export type RhcScoutTier = "S" | "A" | "B" | "C";

export interface RhcScoutLeaderboardParams {
  /** Max results (1–100). Default: 50. */
  limit?: number;
  scout_tier?: RhcScoutTier;
  /** Ordering (nulls last). `scout_score` is an alias of `swarm_3plus_pct`. Default: "swarm_3plus_pct". */
  sort?: "scout_score" | "n_first_touches_30d" | "swarm_3plus_pct" | "swarm_5plus_pct" | "avg_followers_4h";
  /** Leave out KOLs with fewer first touches (1–1000). Default: 30 (below 30 the tier stays null). */
  min_first_touches?: number;
}

/** A KOL's scout score: how often its first touches drew other KOLs within 4 hours. */
export interface RhcScoutScore {
  /** The moment the score describes; every input is at or before it. */
  as_of: string;
  /** First touches in [as_of − 30 d, as_of − 4 h]. */
  first_touches_30d: number;
  avg_followers_4h: number | null;
  /** % of first touches that drew 3 or more other KOLs within 4 h. */
  swarm_3plus_pct: number | null;
  /** % of first touches that drew 5 or more other KOLs within 4 h. */
  swarm_5plus_pct: number | null;
  /** S / A / B / C on swarm_3plus_pct; null below 30 first touches. */
  scout_tier: RhcScoutTier | null;
}

export interface RhcScout extends RhcScoutScore {
  kol_id: string;
  name: string | null;
  twitter_url: string | null;
  avatar_url: string | null;
  /** Every EVM address of this KOL (identity is the KOL, not the address). */
  evm_addresses: string[];
}

export interface RhcScoutLeaderboardResponse {
  chain: Chain;
  as_of: string;
  scouts: RhcScout[];
  count: number;
  min_first_touches: number;
  method: { tier_min_first_touches: number; note: string };
  _rid?: string;
}

// ─── KOL hot tokens (/rhc/kol/hot-tokens) ────────────────────────────────────

export type RhcHotTokensWindow = "5m" | "15m" | "1h" | "6h" | "24h";

export interface RhcHotTokensParams {
  /** Rolling consensus window. Default: "1h". */
  window?: RhcHotTokensWindow;
}

export interface RhcHotToken {
  token_address: string;
  token_symbol: string | null;
  token_name: string | null;
  /** noxa | flap | pons | hood.fun | clanker | null. */
  launchpad: string | null;
  is_graduated: boolean | null;
  /** elite | good | neutral | spammer | null. */
  deployer_tier: DeployerTier | null;
  /** Distinct KOL buyers in the window (>= 2). */
  kols_buying: number;
  buys: number;
  sells: number;
  buy_eth: number;
  /** buy_eth − sell_eth. */
  net_eth: number;
  /** Current market cap. */
  market_cap_usd: number | null;
  last_trade_at: string;
}

export interface RhcHotTokensResponse {
  chain: Chain;
  window: RhcHotTokensWindow;
  tokens: RhcHotToken[];
  count: number;
  _rid?: string;
}

// ─── KOL profile (/rhc/kol/{wallet}) ─────────────────────────────────────────

export interface RhcKolProfileStats {
  trades: number;
  buys: number;
  sells: number;
  buy_eth: number;
  sell_eth: number;
  net_eth: number;
  tokens_traded: number;
  /** e.g. "last 200 trades". */
  window: string;
}

/** A trade in a KOL profile's recent-trades list. Loosely shaped by the API. */
export interface RhcKolProfileTrade {
  token_address?: string;
  token_symbol?: string | null;
  token_name?: string | null;
  action?: TradeAction;
  eth_amount?: number | null;
  token_amount?: number | null;
  price_usd_at_trade?: number | null;
  market_cap_usd_at_trade?: number | null;
  dex?: string;
  tx_hash?: string;
  traded_at?: string;
  [key: string]: unknown;
}

/** `performance` block on `kol.wallet(address, { include_performance: true })` (PRO+). */
export interface RhcKolPerformance {
  status: "available" | "partial" | "unavailable";
  /** Set when unavailable: source_error, no_wallet_trades_in_window, no_sized_trades. */
  reason: string | null;
  winrate_7d: number | null;
  winrate_30d: number | null;
  closed_positions_7d: number;
  closed_positions_30d: number;
  pnl_7d_eth: number | null;
  pnl_30d_eth: number | null;
  /** Per window (`7d`, `30d`): closed_positions, wins, losses, breakeven, winrate, realized_pnl_eth. */
  windows?: Record<string, Record<string, unknown>>;
  median_hold_minutes_30d: number | null;
  auto_strategy_tag: RhcKolStrategyTag | null;
  strategy_reason?: string | null;
  window_days?: number;
  definition?: string;
  /** Snapshot provenance (window_start, data_fingerprint, cost_basis_observable_from, …). */
  notes?: Record<string, unknown>;
}

export interface RhcKolProfileParams {
  /** PRO+: add `performance` (7d/30d FIFO win rate, realized PnL, strategy). */
  include_performance?: boolean;
}

export interface RhcKolProfileResponse {
  chain: Chain;
  evm_address: string;
  kol_name: string | null;
  kol_twitter: string | null;
  stats: RhcKolProfileStats;
  /** 50 most recent trades. */
  trades: RhcKolProfileTrade[];
  /** Only with include_performance=true (PRO+). */
  performance?: RhcKolPerformance;
  _rid?: string;
}

// ─── KOL coordination (/rhc/kol/coordination) ────────────────────────────────

export type RhcCoordinationPeriod = "1h" | "6h" | "24h" | "7d";
/** Cohort direction over the window — net_eth ≥ 0 accumulating, else distributing. */
export type RhcCoordinationSignal = "accumulating" | "distributing";

export interface RhcKolCoordinationParams {
  /** Rolling window. Default: "24h". */
  period?: RhcCoordinationPeriod;
  /** Minimum distinct KOL buyers for a token to qualify (2–50). Default: 2. */
  min_kols?: number;
  /** Max tokens (1–50). Default: 20. */
  limit?: number;
  /** Minimum market cap at the FIRST KOL buy (USD). Tokens with an unknown entry MC are dropped when a band is set. */
  min_mc_usd?: number;
  /** Maximum market cap at the first KOL buy (USD). */
  max_mc_usd?: number;
}

/** One KOL's leg of a coordinated cohort. */
export interface RhcCoordinationKol {
  evm_address: string;
  name: string | null;
  twitter_url: string | null;
  buy_eth: number;
  sell_eth: number;
  /** Sold more ETH than they bought inside the window. */
  exited: boolean;
}

/** One coordinated token — bought by `kol_count` distinct KOLs inside the window. */
export interface RhcCoordinationToken {
  token_address: string;
  token_symbol: string | null;
  token_name: string | null;
  launchpad: string | null;
  is_graduated: boolean | null;
  deployer_tier: DeployerTier | null;
  token_age_minutes: number | null;
  /** Distinct KOL buyers in the window (≥ min_kols). */
  kol_count: number;
  total_buys: number;
  buy_eth: number;
  sell_eth: number;
  /** buy_eth − sell_eth over the window. */
  net_eth: number;
  signal: RhcCoordinationSignal;
  /** KOLs that sold more than they bought. */
  exited_count: number;
  /** kol_count − exited_count. */
  holders_count: number;
  first_buy_at: string;
  last_buy_at: string;
  /** How fast the cohort piled in — last_buy_at − first_buy_at, seconds. */
  time_to_consensus_sec: number;
  market_cap_usd_at_first_buy: number | null;
  current_mc_usd: number | null;
  peak_mc_usd: number | null;
  liquidity_usd: number | null;
  /** Per-KOL breakdown, largest buyer first. */
  kols: RhcCoordinationKol[];
}

export interface RhcKolCoordinationResponse {
  chain: Chain;
  coordination: RhcCoordinationToken[];
  count: number;
  period: RhcCoordinationPeriod;
  min_kols: number;
  _rid?: string;
}

// ─── KOL first touches (/rhc/kol/first-touches) ──────────────────────────────

export interface RhcFirstTouchesParams {
  /** Max events (1–100). Default: 50 — clamped to 20 below PRO. */
  limit?: number;
  /** Only first-touches strictly newer than this ISO 8601 timestamp (poll forward). */
  since?: string;
  /** LEGACY cursor — only first-touches strictly older than this ISO 8601 timestamp. Prefer `cursor`. */
  before?: string;
  /** PREFERRED pagination: `next_cursor` from the previous page — opaque strict (first_buy_at, id) keyset. */
  cursor?: string;
  /** Minimum first-buy size in ETH (0–100000). */
  min_eth?: number;
  /** Only tokens younger than N minutes at first touch (1–43200) — isolates genuinely early calls. */
  token_age_max_min?: number;
  /** Filter by launchpad: pons, flap, clanker, hood.fun, noxa, virtuals. */
  launchpad?: string;
  /** Minimum market cap at first buy (USD). */
  min_mc_usd?: number;
  /** Maximum market cap at first buy (USD). */
  max_mc_usd?: number;
}

/** The KOL behind a first touch. `evm_address` is ULTRA/BUSINESS only. */
export interface RhcFirstTouchKol {
  /** ULTRA/BUSINESS only — `name` and `twitter_url` are always returned. */
  evm_address?: string;
  name: string | null;
  twitter_url: string | null;
}

/** The globally earliest KOL buy on a token — the discovery signal. */
export interface RhcFirstTouch {
  token_address: string;
  token_symbol: string | null;
  token_name: string | null;
  launchpad: string | null;
  is_graduated: boolean | null;
  first_buy_at: string;
  /** Entry size in ETH. */
  eth_amount: number | null;
  token_amount: number | null;
  tx_hash: string;
  /** Token age at the first touch, minutes. */
  token_age_minutes: number | null;
  market_cap_usd_at_first_buy: number | null;
  price_usd_at_first_buy: number | null;
  current_mc_usd: number | null;
  peak_mc_usd: number | null;
  first_kol: RhcFirstTouchKol;
}

export interface RhcKolFirstTouchesResponse extends FreeTierDelayMeta {
  chain: Chain;
  events: RhcFirstTouch[];
  count: number;
  /** LEGACY strict timestamp cursor — pass as `before`. Prefer `next_cursor`. */
  next_before: string | null;
  /** Pass as `cursor` for the next (older) page; null at the end (or when the server cannot offer an exact cursor). */
  next_cursor?: string | null;
  /** Exact (limit+1 probe); null only when the server cannot determine it. */
  has_more?: boolean | null;
  /** Age of the newest event, seconds. */
  data_age_seconds: number | null;
  _rid?: string;
}

// ─── DEX trade tape (/rhc/trades) ────────────────────────────────────────────

export interface RhcTradesParams {
  /** Number of trades to return (1–100). Default: 50. */
  limit?: number;
  /** Filter to one token address (0x, 40 hex). */
  token?: string;
  /** Filter by DEX version. */
  dex?: UniswapVersion;
  /** Filter by direction. */
  action?: TradeAction;
  /** Minimum trade size in ETH. */
  min_eth?: number;
  /** Cursor: trades strictly older than this block_time (ISO 8601). Pass `next_before`. */
  before?: string;
}

/** One raw DEX swap from `/rhc/trades`. */
export interface RhcTrade {
  block_number: number;
  block_time: string;
  tx_hash: string;
  log_index: number;
  dex: string;
  pool: string;
  /** Swap-log recipient — the ROUTER for aggregated swaps. Use trader_eoa for wallet analytics. */
  trader: string | null;
  /**
   * The effective trading account — tx.from on an ordinary transaction, or the
   * ERC-4337 userOp sender when the trade was bundled. Never the router or the
   * bundler. Still an EOA either way (userOp senders here carry an EIP-7702
   * delegation, not a contract account).
   */
  trader_eoa: string | null;
  /** Router/aggregator contract (tx.to). */
  router: string | null;
  /**
   * 2026-10: pool-pair attribution state, present only when recorded.
   * `attributed`: one side is a recognized quote, so `token_address` / `action`
   * are set. `quote_quote` / `equity_equity` / `unsupported_pair`: no basis to
   * call either side the token, so both are null. Absent = not recorded (older,
   * curve-event and archive rows); absent never implies `attributed`.
   */
  pair_status?: "attributed" | "quote_quote" | "equity_equity" | "unsupported_pair";
  token_address: string | null;
  action: TradeAction | null;
  eth_amount: number | null;
  price_native: number | null;
  price_usd: number | null;
  mc_usd_at_trade: number | null;
  /** Effective gas price, gwei. */
  gas_price: number | null;
  /** Transaction position within the block (ordering / sandwich detection). */
  tx_index: number | null;
  /** 4-byte calldata selector. */
  method_selector: string | null;
  /** v3/v4 in-range liquidity at the trade. */
  liquidity: number | null;
  launchpad: string | null;
  /** True if trader_eoa is a tracked KOL wallet. */
  is_kol: boolean;
  kol_name: string | null;
  /** Set if trader_eoa is a known deployer. */
  deployer_tier: DeployerTier | null;
  /** The other side of THIS pool swap (2026-11-14): WETH/ETH/USDG/VIRTUAL or, token-to-token, the other token. Null when the token side is not identified. */
  quote?: RhcTradeQuote | null;
  /** Decimals of the quote leg; null when unknown. */
  quote_decimals?: number | null;
}

export interface RhcTradesResponse {
  chain: Chain;
  trades: RhcTrade[];
  count: number;
  /** Pagination cursor (last row's block_time). */
  next_before: string | null;
  /** Data contract (`rhc-trades.v1`): read time, writer ingest watermark, method, evidence. Absent on older servers. */
  data_contract?: RhcDataContract;
  /** Only when the request opted in with `exact_integers=true` (raw query; this SDK does not send it). */
  exact_integers?: RhcExactIntegersMarker;
  _rid?: string;
}

/** The other side of one pool swap on `/rhc/trades` (added 2026-11-14). */
export interface RhcTradeQuote {
  address?: string;
  symbol?: string | null;
  decimals?: number | null;
}

/**
 * Marker present only when a request opted in with `exact_integers=true`
 * (2026-12-03): the JSON paths served as exact decimal strings, and how many
 * values were served as null because no exact source exists.
 */
export interface RhcExactIntegersMarker {
  applied: true;
  /** JSON paths, e.g. `trades[].liquidity`. */
  fields: string[];
  unavailable: number;
}

/** Evidence vocabulary of a data contract. `unknown` is never rendered as zero. */
export type RhcEvidence = "verified" | "inferred" | "unknown";

/** A position recorded by the WRITER of the source table (never a derived time). */
export interface RhcIngestWatermark {
  source?: string;
  collector?: string;
  stream?: string;
  position?: number;
  position_unit?: "slot" | "block";
  position_time?: string | null;
  recorded_at?: string | null;
  recorded_age_seconds?: number | null;
  semantics?: string;
  /** Freshness bound: status `measured` only when recorded_age_seconds is at most this. */
  fresh_within_seconds?: number;
  /** RHC trades / PnL only: rhc-dex-stream's state at its last committed write. */
  writer_state?: {
    head_block?: number | null;
    lag_blocks?: number | null;
    /** received | work | loss_owed | owed_window | reconnect_owed. */
    binding?: string | null;
    open_loss_owed_ranges?: number | null;
    lowest_open_loss_owed_block?: number | null;
  } | null;
}

/**
 * `data_contract` on trades, holders and wallet PnL: when the answer was
 * assembled (not source freshness), the writer's ingest watermark, method and
 * evidence per component. Additive; absent on older servers.
 */
export interface RhcDataContract {
  /** e.g. `rhc-trades.v1`, `rhc-holders.v1`, `rhc-wallet-pnl.v1`. */
  version?: string;
  assembled_at?: string;
  source_as_of?: string | null;
  source_as_of_evidence?: RhcEvidence;
  source_as_of_basis?: string;
  /** The block the answer is pinned to (holders), else null. */
  source_cursor?: { position?: number; unit?: "slot" | "block" } | null;
  ingest_watermark?: RhcIngestWatermark | null;
  ingest_watermark_status?: "measured" | "stale" | "unmeasured" | "not_applicable";
  ingest_watermark_evidence?: RhcEvidence;
  ingest_note?: string;
  method?: { name?: string; version?: string | null };
  coverage?: Record<string, unknown>;
  /** Evidence per component (rows, completeness, holders, holder_count, realized_pnl, holdings). */
  evidence?: Record<string, RhcEvidence>;
}

// ─── Liquidity removals (/rhc/lp-events) ─────────────────────────────────────

export interface RhcLpEventsParams {
  /** Number of events to return (1–200). Default: 50. */
  limit?: number;
  /** Filter to one token address (0x, 40 hex). */
  token?: string;
  /** Pool address (v2/v3) or bytes32 poolId (v4). */
  pool?: string;
  /** Filter to one liquidity provider — the wallet that pulled (0x, 40 hex). */
  provider?: string;
  /** Filter by DEX version. */
  dex?: UniswapVersion;
  /**
   * Which actions to return (2026-09-23). Default `"remove"` = the historical
   * removals-only feed, unchanged. `"add"` (kept 7 days), `"pool_created"` or
   * `"all"` opt into rows persisted since the WS Phase 3 producer.
   */
  action?: RhcLpAction | "all";
  /** Opaque cursor from `next_before` (same (block_time,id) keyset as /rhc/trades). */
  before?: string;
}

/** A liquidity action on Robinhood Chain. */
export type RhcLpAction = "add" | "remove" | "pool_created";

/**
 * One liquidity event from `/rhc/lp-events`. Without `action` every row is
 * `event: "remove"` (the default feed is removals only). Amounts are raw
 * on-chain uint256 integers as decimal STRINGS; v4 rows carry `liquidity` only
 * (the pool manager emits no token amounts), so `amount0` / `amount1` /
 * `token_amount_raw` are null there.
 */
export interface RhcLpEvent {
  event: RhcLpAction;
  pool: string;
  dex: UniswapVersion;
  fee_tier: number | null;
  token_address: string;
  token_symbol: string | null;
  token_name: string | null;
  token_decimals: number | null;
  launchpad: string | null;
  /** Wallet that removed liquidity. */
  provider: string | null;
  /** True when the provider is the token's own deployer — the classic rug shape. */
  provider_is_token_deployer: boolean;
  provider_deployer_tier: string | null;
  provider_kol_name: string | null;
  /** Raw liquidity units removed (v3/v4). uint256 as string. */
  liquidity: string | null;
  /** Raw token0 amount (v2/v3 only). uint256 as string. */
  amount0: string | null;
  /** Raw token1 amount (v2/v3 only). uint256 as string. */
  amount1: string | null;
  token0: string | null;
  token1: string | null;
  /** amount0 or amount1, whichever is the token side. */
  token_amount_raw: string | null;
  quote_token: string | null;
  quote_amount_raw: string | null;
  block_number: number;
  /** Exact block header timestamp (ISO 8601). */
  block_time: string;
  tx_hash: string;
  log_index: number;
  /* Depth fields (2026-09-23) — null where the pool state was unknown and on older rows. */
  tick_lower?: number | null;
  tick_upper?: number | null;
  /** Signed liquidity change (v3/v4), int256 as string. */
  liquidity_delta?: string | null;
  /** tick_lower <= current tick < tick_upper just before the event; null = tick unknown. */
  in_range?: boolean | null;
  /** liquidity_delta when in range, "0" out of range. */
  active_liquidity_delta?: string | null;
  /** |active delta| / active liquidity before (v3/v4); 0 out of range; adds can exceed 1. */
  active_share?: number | null;
  /** v2 only: amount / reserve before (from the pair's Sync). */
  share_of_reserves?: number | null;
  /** true = a removal of ≥ 25 % of reserves / active liquidity; null for adds, creations and unknown shares. */
  material?: boolean | null;
}

/** Why `active_share` is null / not the relevant share. */
export type RhcLpActiveShareReason = "pool_created" | "not_concentrated" | "pool_state_unknown" | "active_liquidity_unknown" | "no_active_liquidity";

/**
 * `rhc:lp_event` frame `data` (WS channel `rhc:lp_events`, ULTRA / BUSINESS,
 * 2026-09-23). Frame id = `rhc:lp_event:<tx_hash>:<log_index>`. Every key is
 * always present (null when unknown). `in_range` / `active_*` are null with
 * `active_share_reason: "pool_state_unknown"` when the pool's tick was not
 * known — never guessed. `provider` is usually a router / position manager,
 * not the beneficial owner. No USD field.
 */
export interface RhcLpStreamEvent {
  chain: Chain;
  action: RhcLpAction;
  dex: UniswapVersion;
  pool: string;
  token_address: string | null;
  token: { address: string | null; symbol: string | null; decimals: number | null };
  token0: string | null;
  token1: string | null;
  provider: string | null;
  liquidity: string | null;
  /** NULL on v4 — ModifyLiquidity reports no token amounts. */
  amount0: string | null;
  amount1: string | null;
  tick_lower: number | null;
  tick_upper: number | null;
  liquidity_delta: string | null;
  in_range: boolean | null;
  active_liquidity_delta: string | null;
  active_share: number | null;
  active_share_reason: RhcLpActiveShareReason | null;
  share_of_reserves: number | null;
  material: boolean | null;
  block_number: number | null;
  block_time: string | null;
  tx_hash: string;
  log_index: number | null;
}

/** Per-subscription filters for `rhc:lp_events` (all optional, AND; invalid values reject the channel). */
export interface RhcLpEventsFilters {
  addresses?: string[];
  pools?: string[];
  dexes?: UniswapVersion[];
  actions?: RhcLpAction[];
  material_only?: boolean;
  /** 0..1000 — only events whose relevant share (reserves on v2, active on v3/v4) is known and ≥ this. */
  min_share?: number;
}

/** Unlock-schedule event names on `rhc:token_locks` (only with `filters.lifecycle: true`). */
export type RhcTokenLockLifecycleEventName = "rhc:token_unlock_upcoming" | "rhc:token_unlock_available";

/**
 * Filters that switch `rhc:token_locks` to lifecycle mode. Claims, extensions
 * and cancels are NOT observable on Robinhood Chain — only the unlock schedule.
 */
export interface RhcTokenLockLifecycleFilters {
  lifecycle: true;
  events?: RhcTokenLockLifecycleEventName[];
  unlock_kinds?: Array<"cliff" | "final" | "tranche">; // "period" is Solana-only; refused on an RHC-only subscription
  /** Token scope for creates AND lifecycle (≤ 500); applied only with `lifecycle: true`. */
  addresses?: string[];
}

/**
 * `rhc:token_unlock_upcoming` (the lock's NEXT unlock, when it is within 24 h) /
 * `rhc:token_unlock_available` (passed within the last 30 min — claimable PER
 * THE SCHEDULE, NOT claimed). Frame id = `<event>:<event_key>`.
 */
export interface RhcTokenUnlockScheduleEvent {
  event_key: string;
  lock_id: string;
  token_address: string;
  family: string;
  observed_at: string | null;
  unlock_at: string;
  unlock_kind: "cliff" | "final" | "tranche";
  amount_raw: string | null;
  amount_reason: string | null;
  unlocked_total_raw: string | null;
  release_model: "at_end" | "linear" | "tranched";
  claimable?: true;
  chain: Chain;
  locker: string | null;
  kind: string | null;
  subject: string | null;
  lp_kind: string | null;
  lp_pool: string | null;
  sender: string | null;
  recipient: string | null;
  locked_amount_raw: string | null;
  amount_unit: string | null;
  decimals: number | null;
  withdrawals_tracked: false;
}

/* ── WS Phase 4 (2026-09-23): live candles, risk verdicts, deployer tiers ── */

/**
 * `rhc:token_candles` subscribe filters (PRO+). `addresses` is REQUIRED (0x,
 * case-insensitive) and capped per CONNECTION across named subscriptions —
 * PRO 25 / ULTRA 100 / BUSINESS 250, a budget separate from
 * `rhc:token_prices`. Over the cap, a missing scope or a non-boolean
 * `updates` rejects the channel, never truncates.
 */
export interface RhcTokenCandlesFilters {
  addresses: string[];
  /** Also receive the in-progress minute as `rhc:candle_update` (a state stream). Default false. */
  updates?: boolean;
}

/**
 * `rhc:candle_closed` / `rhc:candle_revised` frame `data` — the STORED
 * 1-minute row (`rhc_ohlc_1m`), identical live and on a durable resume.
 * Every key is always present (null when unknown). Frame id =
 * `candle:robinhood:<address>:<bucket_start epoch s>`, plus `:r<n>` for the
 * n-th revision (not event-prefixed). `revision` 0 = the close as first
 * written; a rewrite (restart merge, spoofed-pool purge) bumps it and is
 * announced as `rhc:candle_revised` with the full rewritten row.
 */
export interface RhcCandleClosedEvent {
  chain:               Chain;
  address:             string;
  bucket_start:        string;
  /** bucket_start + 60 s. */
  bucket_end:          string;
  /** When the row was first written. */
  closed_at:           string | null;
  revision:            number;
  /** Latest rewrite; null for revision 0. */
  revised_at:          string | null;
  open_price_usd:      number | null;
  high_price_usd:      number | null;
  low_price_usd:       number | null;
  close_price_usd:     number | null;
  open_mc_usd:         number | null;
  high_mc_usd:         number | null;
  low_mc_usd:          number | null;
  close_mc_usd:        number | null;
  close_liquidity_usd: number | null;
  close_supply:        number | null;
  volume_usd:          number | null;
  buy_volume_usd:      number | null;
  sell_volume_usd:     number | null;
  trades:              number | null;
  buy_count:           number | null;
  sell_count:          number | null;
  dex:                 string | null;
  pool_address:        string | null;
  final:               true;
  source:              "rhc_ohlc_1m";
}

/**
 * `rhc:candle_update` frame `data` (only with `filters.updates: true`) — the
 * producer's in-progress minute, ≤ 1 per address per second. A state stream:
 * no id / seq, never replayed, no snapshot on subscribe.
 */
export interface RhcCandleUpdateEvent {
  chain:           Chain;
  address:         string;
  bucket_start:    string;
  bucket_end:      string;
  open_price_usd:  number | null;
  high_price_usd:  number | null;
  low_price_usd:   number | null;
  close_price_usd: number | null;
  close_mc_usd:    number | null;
  volume_usd:      number | null;
  trades:          number | null;
  final:           false;
  /** The producer's timestamp of this state (ISO). */
  as_of:           string | null;
  source:          "rhc-dex-stream:open_candle";
}

/**
 * `rhc:token_risk` subscribe filters (PRO+). `addresses` is REQUIRED (0x,
 * lowercased), capped per connection PRO 25 / ULTRA 100 / BUSINESS 250.
 */
export interface RhcTokenRiskFilters {
  addresses: string[];
  /** Non-empty subset of the channel's event types. */
  risk_events?: Array<"rhc:risk_verdict_changed">;
  /** Send one `rhc:risk_verdict` snapshot per address on subscribe / scope change / resume. Default true. */
  risk_snapshot?: boolean;
}

/** A stored RHC risk verdict (event `before` / `after`, snapshot `verdict`). */
export interface RhcRiskVerdict {
  /** 100 − penalties: HIGHER = SAFER — the opposite of Solana's `risk_score`; never compare the two. */
  score:           number | null;
  sellable:        boolean | null;
  sellable_reason: string | null;
  proxy_kind:      string | null;
  upgradeable:     boolean | null;
  owner_model:     string | null;
  can_mint:        boolean | null;
  can_pause:       boolean | null;
  lp_custody:      string | null;
  lp_burned_pct:   number | null;
  code_size:       number | null;
  flags:           string[];
}

/**
 * `rhc:risk_verdict_changed` — a sweep recheck stored a verdict that differs
 * in a diffed field. The change happened somewhere in
 * `(previous_checked_at, checked_at]` (days to weeks), never at `checked_at`.
 * A first assessment is never an event. Frame id =
 * `rhc:risk_verdict_changed:<event_key>`.
 */
export interface RhcRiskVerdictChangedEvent {
  chain:               Chain;
  token_address:       string;
  /** `<token>:verdict:<checked_at epoch ms>`. */
  event_key:           string;
  changed:             Array<"score" | "sellable" | "proxy_kind" | "upgradeable" | "owner_model" | "can_mint" | "can_pause" | "lp_custody" | "flags">;
  flags_added:         string[];
  flags_removed:       string[];
  before:              RhcRiskVerdict;
  after:               RhcRiskVerdict;
  checked_at:          string;
  previous_checked_at: string | null;
  score_semantics:     "higher_is_safer";
  detection: {
    method:                 "recheck_sweep";
    recheck_target_hours:   number;
    sweep_interval_minutes: number;
    min_liquidity_usd:      number;
    note:                   string;
  };
  written_at: string;
  source:     "rhc_token_risk";
}

/**
 * `rhc:risk_verdict` snapshot frame `data` (frame `snapshot: true`, no id /
 * seq): the CURRENT stored verdict of one scoped address.
 */
export interface RhcRiskVerdictSnapshot {
  chain:           Chain;
  token_address:   string;
  /** false = never assessed (verdict and checked_at null). */
  assessed:        boolean;
  verdict:         RhcRiskVerdict | null;
  checked_at:      string | null;
  score_semantics: "higher_is_safer";
  source:          "rhc_token_risk";
}

/**
 * `rhc:wallet_scores` subscribe filters (PRO+). `wallets` is REQUIRED — 0x
 * deployer addresses (lowercased) — capped per connection PRO 25 / ULTRA 100 /
 * BUSINESS 250. A subscription that also holds the Solana `wallet:scores`
 * channel may mix in base58 wallets; an entry of a chain the subscription does
 * not hold is refused.
 */
export interface RhcWalletScoresFilters {
  wallets: string[];
  /** Optional subset of the held channels' event types. */
  score_events?: Array<"rhc:deployer_tier_changed" | "deployer:tier_changed" | "kol:score_state_changed">;
}

/**
 * `rhc:deployer_tier_changed` — the 5-min `mv_rhc_deployers` refresh found a
 * different tier ("recomputed at T", not "changed at T"). A deployer appearing
 * `neutral` is not an event; entering a ranked tier is (`tier_before:
 * "neutral"`), a first appearance already ranked has `tier_before: null` +
 * `first_appearance: true`, vanishing from the matview has `tier_after: null`.
 * Frame id = `rhc:deployer_tier_changed:<event_key>`.
 */
export interface RhcDeployerTierChangedEvent {
  /** `<address>:<refresh epoch ms>`. */
  event_key:        string;
  chain:            Chain;
  address:          string;
  tier_before:      DeployerTier | null;
  tier_after:       DeployerTier | null;
  first_appearance: boolean;
  /** null when the deployer left the matview. */
  stats: {
    tokens_deployed:  number | null;
    graduated:        number | null;
    graduation_rate:  number | null;
    runners:          number | null;
    runner_rate:      number | null;
    best_peak_mc_usd: number | null;
    first_deploy_at:  string | null;
    last_deploy_at:   string | null;
  } | null;
  computed_at: string;
  source:      "matview_refresh";
  matview:     "mv_rhc_deployers";
}

/** Filters for the `rhc:token_bundles` channel (all optional, AND-combined; invalid values reject the channel). */
export interface RhcTokenBundlesFilters {
  /** Only these 0x token addresses (at most 250, case-insensitive). */
  addresses?: string[];
  /** Minimum distinct trading accounts in the cluster (3-50, count at detection). */
  min_wallets?: number;
  /** Minimum accounts new to the token (3-50). */
  min_new_wallets?: number;
  /** launch = within 5 minutes of the token's first sighting. */
  phases?: Array<"launch" | "later" | "unknown">;
  /** Only clusters where one transaction carried 3+ of the buyers. */
  atomic_only?: boolean;
  /** Only these event types (default both). */
  bundle_events?: Array<"rhc:token_bundle_cluster" | "rhc:token_bundle_exit">;
}

/**
 * `rhc:token_bundle_cluster` on WS `rhc:token_bundles` (PRO+): one NEW
 * same-block buy cluster on a Robinhood Chain token, launch or later: 3 or more
 * effective trading accounts (ERC-4337 senders resolved) bought in one block
 * and 3 or more of them were new to the token. Announced once; evidence, not a
 * verdict. Share held now: `tokens.bundleShare()`.
 */
export interface RhcTokenBundleClusterEvent {
  /** bundle_cluster_events row id (dedupe key). */
  id: number;
  chain: Chain;
  token_address: string;
  block_number: number;
  at: string;
  minutes_after_launch: number | null;
  phase: "launch" | "later" | "unknown";
  launch_at: string | null;
  wallet_count: number;
  new_wallets: number;
  same_tx_groups: number;
  eth_volume: number | null;
  /** The token's own leg, raw uint256 as a decimal string. */
  token_volume_raw: string | null;
  /** Up to 50 buyer accounts (lowercase). */
  wallets: string[];
  detected_at: string;
}

/**
 * `rhc:token_bundle_exit` on WS `rhc:token_bundles` (PRO+): an announced
 * cluster's accounts have sold `threshold_pct` (25 / 50 / 90 / 100) % of what
 * they bought IN the cluster, each threshold once. Only sells by the bundle
 * accounts themselves, followed for 7 days after detection.
 */
export interface RhcTokenBundleExitEvent extends Omit<RhcTokenBundleClusterEvent, "eth_volume" | "token_volume_raw" | "wallets"> {
  cluster_id: number;
  cluster_detected_at: string | null;
  threshold_pct: 25 | 50 | 90 | 100;
  wallets_tracked: number;
  wallets_sold: number;
  wallets_exited: number;
  bought_tokens_raw: string | null;
  sold_tokens_raw: string;
  sold_pct: number | null;
  realized_eth: number;
  last_sell_at: string | null;
  recent_sells: Array<{ wallet: string; tx_id: string; tokens_raw: string | null; eth: number | null; at: string }>;
}

// ── Position watch: WS `position:warnings` (PRO+, both chains, live since 2026-12-09) ──

/**
 * Warning kinds on `position:warnings`.
 * Emitted today: `bundle_exit`, `kol_sell`, `unlock_available`.
 * NOT YET EMITTED (built, server flags off; typed so clients compile against
 * them ahead of activation, ULTRA+ when they ship): `liquidity_removed`,
 * `dev_sell`. Handle an unknown `type` gracefully: more kinds can be added.
 */
export type PositionWarningType =
  | "bundle_exit"
  | "kol_sell"
  | "unlock_available"
  /** NOT YET EMITTED (server flag off). ULTRA+ when activated. */
  | "liquidity_removed"
  /** NOT YET EMITTED (server flag off). ULTRA+ when activated. */
  | "dev_sell";

/** Subscribe filters for `position:warnings`: at least one list is REQUIRED; both count toward ONE union per connection (PRO 25 / ULTRA 100 / BUSINESS 250 tokens). */
export interface PositionWarningsFilters {
  /** Solana mints. */
  mints?: string[];
  /** Robinhood Chain token addresses (lowercased by the server). */
  addresses?: string[];
}

/** bundle_exit: the token's bundle cluster sold 25 / 50 / 90 / 100 % of its cluster buy. Severity high at 90 % or more, medium at 50 %, else low. */
export interface PositionWarningBundleExitDetail {
  cluster_id: number | null;
  threshold_pct: number | null;
  /** A FRACTION 0..1 (not a percentage). */
  sold_fraction: number | null;
  wallet_count: number | null;
}

/** kol_sell (Solana): a tracked KOL sold the token. Severity medium. */
export interface PositionWarningKolSellSolanaDetail {
  wallet: string | null;
  kol_name: string | null;
  sol_amount: number | null;
  tx_signature: string | null;
}

/** kol_sell (Robinhood Chain): a tracked KOL sold the token. Severity medium. */
export interface PositionWarningKolSellRhcDetail {
  wallet: string | null;
  eth_amount: number | null;
  tx_hash: string | null;
  log_index: number | null;
}

/** unlock_available (Solana): a lock / vesting tranche became claimable per its schedule (NOT claimed). Severity medium. */
export interface PositionWarningUnlockSolanaDetail {
  lock_account: string | null;
  program: string | null;
  unlock_at: string | null;
  /** Base units, decimal string. */
  amount_raw: string | null;
  locked_amount_raw: string | null;
  decimals: number | null;
}

/** unlock_available (Robinhood Chain): claimable per the schedule, NOT claimed. Severity medium. */
export interface PositionWarningUnlockRhcDetail {
  lock_id: string | null;
  family: string | null;
  unlock_at: string | null;
  /** Base units, decimal string. */
  amount_raw: string | null;
  subject: string | null;
}

/**
 * liquidity_removed: NOT YET EMITTED (server flag off). A material removal
 * (at least 25 % of the pool's reserves or ACTIVE liquidity) from a proven
 * pool. Severity high at 75 % or more, medium at 50 %, else low. The field set
 * differs per chain; every field may be null.
 */
export interface PositionWarningLiquidityRemovedDetail {
  dex: string | null;
  pool: string | null;
  provider: string | null;
  /** Share of the pool removed, 0..1. */
  share_removed: number | null;
  share_basis: "reserves" | "active_liquidity";
  // Robinhood Chain
  liquidity_delta?: string | null;
  block_number?: number | null;
  tx_hash?: string | null;
  log_index?: number | null;
  // Solana
  token_amount_raw?: string | null;
  token_share_removed?: number | null;
  quote_mint?: string | null;
  quote_amount_raw?: string | null;
  instruction?: string | null;
  signature?: string | null;
  slot?: number | null;
  // Solana concentrated pools (share_basis "active_liquidity")
  share_source?: "pool_event" | "post_tx_pool_state" | null;
  tick_current?: number | null;
  active_liquidity_removed_raw?: string | null;
  active_liquidity_before_raw?: string | null;
}

/**
 * dev_sell: NOT YET EMITTED (server flag off). The token's proven developer
 * wallet sold it. Severity high at 5 % of supply or more, medium at 1 %, else
 * low; medium when the supply share is unknown. Robinhood Chain: decimals, ui
 * amount and supply share are null.
 */
export interface PositionWarningDevSellDetail {
  deployer_wallet: string | null;
  signature: string | null;
  slot: number | null;
  /** Base units, decimal string. */
  token_amount_raw: string | null;
  token_decimals: number | null;
  token_amount: number | null;
  quote_amount: number | null;
  quote_mint: string | null;
  venue: string | null;
  /** Percent units (5 = 5 %); null = unknown. */
  supply_pct: number | null;
}

/** `data` of a `position:warning` frame on `position:warnings`. */
export interface PositionWarningEvent {
  /** Stable `pw1:<source event type>:<source frame id>`, the same on a recovered source event. Dedupe on it. */
  id: string;
  type: PositionWarningType;
  chain: "solana" | "robinhood";
  /** Solana mint, or lowercased Robinhood Chain address. */
  token: string;
  severity: "high" | "medium" | "low";
  observed_at: string | null;
  source: { channel: string; event: string; id: string };
  detail:
    | PositionWarningBundleExitDetail
    | PositionWarningKolSellSolanaDetail
    | PositionWarningKolSellRhcDetail
    | PositionWarningUnlockSolanaDetail
    | PositionWarningUnlockRhcDetail
    | PositionWarningLiquidityRemovedDetail
    | PositionWarningDevSellDetail;
}

/** `data` of the `position:status` frame sent after each subscribe on `position:warnings`. */
export interface PositionStatusEvent {
  version: number;
  watching: { mints: number; addresses: number };
  cap_per_connection: number;
  sources: Array<{
    event: string;
    type: PositionWarningType;
    chain: "solana" | "robinhood";
    source_channel: string;
    /** false = your tier does not receive this source. */
    delivered: boolean;
    last_source_event_at: string | null;
    /** "not_in_v1" today (no warning replay). */
    replay: string;
    durable_history: string | null;
  }>;
  gap_note?: string;
}

export interface RhcLpEventsResponse {
  chain: Chain;
  events: RhcLpEvent[];
  count: number;
  has_more: boolean;
  /** Opaque pagination cursor; pass back as `before`. */
  next_before: string | null;
  /** Honesty block: the actions this response covers (["remove"] by default), adds_persisted, note, since. */
  coverage: {
    events: string[];
    adds_persisted: boolean | null /* null when the probe failed */;
    adds_retention_days?: number;
    note: string;
    since: string;
  };
  _rid?: string;
}

// ─── Token discovery (/rhc/tokens) ───────────────────────────────────────────

export type RhcTokensSort = "last_trade" | "market_cap" | "liquidity" | "peak_mc";

export interface RhcTokensListParams {
  /** Number of tokens to return (1–100). Default: 50. */
  limit?: number;
  /** Ordering (all descending): most recent trade, market cap, current liquidity, or all-time-high MC. Default: "last_trade". */
  sort?: RhcTokensSort;
  /** Minimum current market cap (USD). */
  min_mc_usd?: number;
  /** Minimum current liquidity (USD). */
  min_liquidity_usd?: number;
  /** Filter by launchpad: pons, flap, clanker, hood.fun, noxa, virtuals. */
  launchpad?: string;
}

export interface RhcTokenListItem {
  token_address: string;
  symbol: string | null;
  name: string | null;
  launchpad: string | null;
  is_graduated: boolean | null;
  deployer_address: string | null;
  deployer_tier: DeployerTier | null;
  price_usd: number | null;
  market_cap_usd: number | null;
  fdv_usd: number | null;
  peak_mc_usd: number | null;
  peak_mc_at: string | null;
  /** Percent below all-time-high MC. */
  drawdown_from_peak_pct: number | null;
  liquidity_usd: number | null;
  primary_dex: string | null;
  primary_pool: string | null;
  last_trade_time: string | null;
}

export interface RhcTokensListResponse {
  chain: Chain;
  tokens: RhcTokenListItem[];
  count: number;
  sort: string;
  /** sort=newest only — echoes the request's `since`. */
  since?: string | null;
  /** sort=newest only — feed back as `since` to poll for newer launches. */
  next_since?: string | null;
  /** sort=newest / sort=oldest only — first_seen_at semantics and the cursor contract. */
  note?: string;
  /** sort=oldest only — echoes the request's `after`. */
  after?: string | null;
  /** sort=oldest only — false ONLY when the candidates ran out. */
  has_more?: boolean;
  /** sort=oldest only — echoes the request's `cursor`. */
  cursor?: string | null;
  /** sort=oldest only (PREFERRED) — feed back as `cursor`; null = walk complete. */
  next_cursor?: string | null;
  /** sort=oldest only, LEGACY inclusive cursor — feed back as `after` (dedupe on token_address). */
  next_after?: string | null;
  /** Present when a filter had to be scanned after the candidate fetch. */
  scan?: FeedScanInfo;
  _rid?: string;
}

// ─── Tokenized equities (/rhc/equities) ──────────────────────────────────────

export type RhcEquitiesSort = "volume" | "trades" | "market_cap" | "last_trade" | "symbol";

export interface RhcEquitiesParams {
  /** Ordering. Default: "volume" (24h ETH volume). */
  sort?: RhcEquitiesSort;
  /** Number of equities to return (1–300). Default: 100. */
  limit?: number;
  /** Exact ticker, case-insensitive (e.g. "NVDA"). */
  symbol?: string;
  /** Substring of symbol or name. */
  q?: string;
}

/**
 * One official Robinhood tokenized equity (stock or ETF). Identity is the
 * issuer BEACON, never the name: a token is listed only if its contract is an
 * EIP-1967 beacon proxy on Robinhood's issuer beacon (`issuer_beacon`), so the
 * fake "GameStop • Robinhood Token" contracts never appear here.
 */
export interface RhcEquity {
  token_address: string;
  symbol: string | null;
  /** Underlying name with the "• Robinhood Token" suffix stripped (display only). */
  name: string | null;
  onchain_name: string | null;
  asset_class: "equity";
  /** Always true here — beacon-verified by construction. */
  verified: boolean;
  issuer_beacon: string | null;
  decimals: number | null;
  listed_at: string | null;
  price_usd: number | null;
  price_native: number | null;
  market_cap_usd: number | null;
  fdv_usd: number | null;
  peak_mc_usd: number | null;
  liquidity_usd: number | null;
  liquidity_basis: string | null;
  primary_dex: string | null;
  primary_pool: string | null;
  last_trade_time: string | null;
  trades_24h: number;
  volume_eth_24h: number;
  buys_24h: number;
  sells_24h: number;
  buyers_24h: number;
  sellers_24h: number;
}

export interface RhcEquitiesResponse {
  chain: Chain;
  equities: RhcEquity[];
  count: number;
  /** Total beacon-verified equities known, before `limit` / filters. */
  total_equities: number;
  sort: string;
  /** How identity is established: `method: "beacon"`, the issuer beacon address, and a note. */
  identity: { method: string; issuer_beacon: string; note: string };
  stats_window: "24h";
  stats_as_of: string;
  _rid?: string;
}

// ─── Token snapshot (/rhc/tokens/{address}) ──────────────────────────────────

/**
 * Where a token's `liquidity_usd` comes from: `pool_balances` = uniswap-v2/v3
 * pool token balances; `v4_virtual_ceiling` = uniswap-v4 virtual reserves
 * clamped to the PoolManager (a ceiling); `bonding_curve_reserve` = 2x a
 * launchpad curve's quote reserve from contract state; `unknown_venue` = no
 * recognised primary venue.
 */
export type RhcLiquiditySource = "pool_balances" | "v4_virtual_ceiling" | "bonding_curve_reserve" | "unknown_venue";
/** `available` = positive figure; `verified_zero` = explicit 0 from chain state; `unavailable` = liquidity_usd is null. */
export type RhcLiquidityStatus = "available" | "verified_zero" | "unavailable";

/** Reputation fields are null while the deployer is not yet in the reputation view (`history_status: "pending"`) or the lookup failed (`"unavailable"`). */
export interface RhcTokenDeployer {
  address: string;
  tier: DeployerTier | null;
  tokens_deployed: number | null;
  graduation_rate: number | null;
  runner_rate: number | null;
  runners: number | null;
  best_peak_mc_usd: number | null;
  launchpads: string[] | null;
  /** The creator is resolved from the token row. */
  identity_status?: "known";
  /** computed | pending (not in the reputation view yet) | unavailable (lookup failed — not the same as "new"). */
  history_status?: "computed" | "pending" | "unavailable";
}

export interface RhcTokenKolParticipant {
  kol_id: string;
  name: string | null;
  twitter_url: string | null;
  buys: number;
  sells: number;
  last_trade_at: string | null;
}

export interface RhcTokenKolActivity {
  distinct_kols: number;
  /** Up to 20 distinct KOL names. */
  names: string[];
  buys: number;
  sells: number;
  net_eth: number;
  distinct_wallets?: number;
  buy_eth?: number;
  sell_eth?: number;
  /** Up to 20 per-KOL rows. */
  participants?: RhcTokenKolParticipant[];
  /** Identity the counts are keyed on (e.g. "kol_wallet_id"). */
  identity?: string;
  /** all_time (exact aggregate) or latest_trades (fallback sample). */
  window?: { kind: "all_time" | "latest_trades"; first_trade_at: string | null; last_trade_at: string | null };
  /** "all_trades" or "latest_<N>_trades". */
  basis?: string;
  /** Fallback sample only. */
  sample_size?: number;
  /** false when a full fallback sample may have cut older trades. */
  complete?: boolean;
  /** Free-tier delay disclosure (only this block is delayed). */
  delay?: string;
  as_of?: string;
  delay_note?: string;
  upgrade?: string;
}

export interface RhcTokenSnapshot {
  chain: Chain;
  token_address: string;
  symbol: string | null;
  name: string | null;
  decimals: number | null;
  launchpad: string | null;
  is_graduated: boolean | null;
  graduated_pool: string | null;
  graduated_at: string | null;
  deployer_address: string | null;
  /** known | unresolved (no creator on the token row) | unavailable (token row not found). */
  deployer_identity_status?: "known" | "unresolved" | "unavailable";
  first_seen_at: string | null;
  token_age_minutes: number | null;
  price_usd: number | null;
  price_native: number | null;
  /** Time of the trade that set the price. */
  price_observed_at?: string | null;
  price_age_seconds?: number | null;
  price_is_stale?: boolean;
  price_updated_at?: string | null;
  market_cap_usd: number | null;
  fdv_usd: number | null;
  peak_mc_usd: number | null;
  peak_mc_at: string | null;
  drawdown_from_peak_pct: number | null;
  total_supply_raw: string | null;
  liquidity_usd: number | null;
  /** `v4_virtual_ceiling` = Uniswap v4 virtual-reserve ceiling, not measured TVL. */
  liquidity_basis?: "v4_virtual_ceiling" | "measured";
  liquidity_note?: string;
  /** Where liquidity_usd comes from (2026-10-13). */
  liquidity_source?: RhcLiquiditySource;
  /** `unavailable` = liquidity_usd is null (unknown, not measured yet); null never means zero. */
  liquidity_status?: RhcLiquidityStatus;
  primary_dex: string | null;
  primary_pool: string | null;
  last_trade_time: string | null;
  /** Deployer reputation. */
  deployer: RhcTokenDeployer | null;
  /** Up to 10 other tokens by the same deployer (symbol or address). */
  deployer_other_tokens: string[];
  kol_activity: RhcTokenKolActivity;
  /** Up to 20 pools with reserves/liquidity/sqrt_price (+ `liquidity_basis`). */
  pools: Array<Record<string, unknown>>;
  /** Fields whose enrichment read failed (e.g. "deployer_other_tokens"). */
  degraded_fields?: string[];
  /** Project-published information (socials, description, logo) with per-field provenance. Null is unknown, never a verified absence. */
  project?: RhcTokenProject;
  /** Only when the request opted in with `exact_integers=true` (raw query; this SDK does not send it). */
  exact_integers?: RhcExactIntegersMarker;
  _rid?: string;
}

/** Where one `project` field came from. */
export interface RhcTokenProjectSource {
  /** Metadata document URL, or `dexscreener`. */
  source?: string;
  /** JSON path inside that document, or the DexScreener field name. */
  path?: string;
  observed_at?: string | null;
}

/** `project` on the token snapshot. Every field is null (or empty) when nothing was published or resolved yet. */
export interface RhcTokenProject {
  name?: string | null;
  symbol?: string | null;
  github?: string | null;
  website?: string | null;
  twitter?: string | null;
  telegram?: string | null;
  discord?: string | null;
  description?: string | null;
  image_url?: string | null;
  /** The metadata document (token URI) the snapshot was read from. */
  source?: string | null;
  observed_at?: string | null;
  created_on?: string | null;
  /** Per-field provenance keyed by project field name. */
  sources?: Record<string, RhcTokenProjectSource>;
  /** Publisher metadata document verbatim (deployer-controlled, no fixed schema). */
  metadata?: Record<string, unknown> | null;
  onchain_metadata?: Record<string, unknown> | null;
  additional_documents?: Array<{ source?: string; metadata?: Record<string, unknown> | null; truncated?: boolean }>;
  metadata_truncated?: boolean;
  /** Whether the project website mentions this token. */
  website_check?: {
    status?: "not_checked" | "found" | "not_found_on_checked_page" | "unreachable";
    source?: string;
    token?: string;
    observed_at?: string;
  };
}

// ─── OHLC candles (/rhc/tokens/{address}/candles) ────────────────────────────

export interface RhcCandlesParams {
  /** Number of candles (most recent first, returned chronological). 1–1000. Default: 240. */
  limit?: number;
  /** Lower bound on bucket_start (ISO 8601). */
  from?: string;
  /** Upper bound on bucket_start (ISO 8601). */
  to?: string;
}

export interface RhcCandle {
  bucket_start: string;
  open_price_usd: number;
  high_price_usd: number;
  low_price_usd: number;
  close_price_usd: number;
  open_mc_usd: number | null;
  high_mc_usd: number | null;
  low_mc_usd: number | null;
  close_mc_usd: number | null;
  close_liquidity_usd: number | null;
  close_supply: number | null;
  volume_usd: number;
  volume_buy_usd: number | null;
  volume_sell_usd: number | null;
  trades: number;
  buy_count: number | null;
  sell_count: number | null;
  dex: string | null;
  pool_address: string | null;
}

export interface RhcCandlesResponse {
  chain: Chain;
  token_address: string;
  /** e.g. "1m". */
  timeframe: string;
  /** Candles ordered oldest → newest. */
  candles: RhcCandle[];
  count: number;
  /** Requested window bounds (ISO 8601), echoed. */
  from?: string | null;
  to?: string | null;
  /** true when the server's page budget ran out before `limit` candles or `from` were reached. */
  truncated?: boolean;
  /** Added 2026-11-07: only stored candles are returned; an empty bucket is absent, never synthesized. */
  gap_fill?: "none";
  /** Added 2026-11-07: start of the bucket containing `as_of`. A candle with `bucket_start` at or after it is still OPEN. */
  open_bucket_start?: string;
  /** Oldest instant actually searched; equals `from` when the whole window was scanned. */
  covered_from?: string | null;
  _rid?: string;
}

// ─── KOL consensus (/rhc/tokens/{address}/kol-consensus) ─────────────────────

export interface RhcKolConsensus {
  total_kol_buyers: number;
  total_kol_sellers: number;
  /** Fraction of KOL buyers who also sold (0–1). */
  kol_exit_rate: number;
  net_flow_eth: number;
  total_buy_eth: number;
  total_sell_eth: number;
  first_kol_buy_at: string | null;
  last_kol_buy_at: string | null;
  first_touch_wallet: string | null;
  first_touch_at: string | null;
  /** Median MC at KOL buy — over buys that carried an MC-at-trade. Null under the pricer's liquidity gate. */
  median_entry_mc_usd: number | null;
  /** Number of buys with a market_cap_usd_at_trade — the median's sample size. */
  entry_mc_samples: number;
  total_trades: number;
  /** ULTRA only — distinct KOL buyer wallets. */
  buyers?: string[];
  /** ULTRA only — KOL wallets that bought and sold. */
  exited?: string[];
}

export interface RhcKolConsensusResponse {
  chain: Chain;
  token_address: string;
  current_mc_usd: number | null;
  current_price_usd: number | null;
  /** Null when no tracked KOL has traded the token. */
  consensus: RhcKolConsensus | null;
  _rid?: string;
}

// ─── Buyer quality (/rhc/tokens/{address}/buyer-quality) ─────────────────────

export type QualityConfidence = "low" | "medium" | "high" | "insufficient_data";
export type QualitySignal = "positive" | "neutral" | "negative";

export interface RhcBuyerQualityBreakdown {
  early_buyers_analyzed: number;
  alpha_wallet_count: number;
  kol_count: number;
  /** Early buyers flagged as part of a same-block launch bundle. */
  bundle_buyer_count: number;
  /** Early buyers on the rolling dump-cluster list (informational — does not move the score). */
  dump_cluster_count: number;
  /** Early buyers with ≥5 recent early-buyer appearances of any kind (dump_cluster_count is a subset). */
  recycled_early_buyer_count: number;
  /** Percent (0–100), non-bot buyers with ≥3 tokens of history. */
  avg_historical_win_rate: number | null;
  bot_dominated: boolean;
  /** Early buyers with any trading history. */
  wallets_with_history?: number;
  /** Buyers whose win rate fed the score (what `confidence` counts). */
  qualified_win_rate_wallets?: number;
}

export interface RhcBuyerQuality {
  score: number;
  confidence: QualityConfidence;
  signal: QualitySignal;
  breakdown: RhcBuyerQualityBreakdown;
}

export interface RhcBuyerQualityCoverage {
  bundle_detection: "available";
  dump_cluster_signal: "available";
  note?: string;
  /** Pre-2026-07-18 launches: the cohort is the earliest ATTRIBUTED buyers. */
  earliest_buyers_caveat?: string;
}

export interface RhcBuyerQualityParams {
  /** PRO+: add `dump_cluster_held_now`, the dump-cluster early buyers' CURRENT balanceOf from our node. */
  include_balances?: boolean;
}

export interface RhcBuyerQualityResponse {
  chain: Chain;
  token_address: string;
  current_mc_usd: number | null;
  /** distinct_first_buy (first 20 distinct buyer EOAs) or legacy_row_window. */
  cohort_selection?: "distinct_first_buy" | "legacy_row_window";
  quality: RhcBuyerQuality;
  coverage?: RhcBuyerQualityCoverage;
  /**
   * Only with include_balances=true (PRO+): the early buyers counted in
   * `dump_cluster_count` and what they hold NOW (balanceOf). Totals only when
   * every member was read.
   */
  dump_cluster_held_now?: {
    cohort_size: number;
    /** Dump-cluster members among the early buyers (= dump_cluster_count). */
    members: number;
    held_now: RhcHeldNow;
    wallets: Array<{ wallet: string; balance_now: RhcBalanceNow | null }>;
    note: string;
  };
  /** Present only when buyer data is insufficient. */
  note?: string;
  _rid?: string;
}

// ─── Token batch (POST /rhc/token/batch) ─────────────────────────────────────

/** Deployer reputation attached to a batch entry. The rate fields are absent when the deployer has no reputation row yet. */
export interface RhcBatchTokenDeployer {
  address: string;
  /** How the deployer was attributed (e.g. the launchpad's factory event). */
  source: string | null;
  tier?: DeployerTier;
  tokens_deployed?: number;
  graduated?: number;
  graduation_rate?: number;
  runners?: number;
  runner_rate?: number;
}

/** One entry of a `POST /rhc/token/batch` response. Unknown addresses come back as `found: false`. */
export type RhcBatchToken =
  | { address: string; found: false }
  | {
      address: string;
      found: true;
      symbol: string | null;
      name: string | null;
      decimals: number | null;
      launchpad: string | null;
      is_graduated: boolean | null;
      graduated_at: string | null;
      first_seen_at: string | null;
      price_usd: number | null;
      market_cap_usd: number | null;
      fdv_usd: number | null;
      liquidity_usd: number | null;
      /** Where liquidity_usd comes from (2026-10-13). */
      liquidity_source?: RhcLiquiditySource;
      /** `unavailable` = liquidity_usd is null; null never means zero. */
      liquidity_status?: RhcLiquidityStatus;
      peak_mc_usd: number | null;
      peak_mc_at: string | null;
      primary_dex: string | null;
      last_trade_time: string | null;
      deployer: RhcBatchTokenDeployer | null;
    };

export interface RhcTokenBatchResponse {
  chain: Chain;
  /** One entry per REQUESTED address, in order, after de-duplication. */
  tokens: RhcBatchToken[];
  /** Address count AFTER de-duplication. */
  requested: number;
  found: number;
  _rid?: string;
}

// ─── Batch buyer quality (POST /rhc/tokens/batch/buyer-quality) ──────────────

/** One entry of a batch buyer-quality response — a score, or a per-token error. */
export type RhcBatchBuyerQuality =
  | RhcBuyerQualityResponse
  | { chain: Chain; token_address: string; error: string };

export interface RhcBatchBuyerQualityResponse {
  chain: Chain;
  tokens: RhcBatchBuyerQuality[];
  requested: number;
  /** Entries that scored (the rest carry `error`). */
  scored: number;
  /** Hard cap of 20 — lower than the Solana batch cap of 50, echoed so a rejected batch shows why. */
  max_addresses: number;
  coverage?: RhcBuyerQualityCoverage;
  _rid?: string;
}

// ─── Launch-bundle detection (/rhc/tokens/{address}/bundle) ──────────────────

/** Robinhood Chain is an Arbitrum Orbit L2 with no atomic multi-signer tx — so no `atomic_tx` kind. */
export type RhcBundleKind = "same_block" | "none";

export interface RhcBundleSummary {
  /** Bundle-cohort size (0 when none). */
  wallet_count: number;
  bundle_kind: RhcBundleKind;
  /** Net tokens still held ÷ tokens bought, [0,1]. The primary signal. */
  held_ratio: number | null;
  /** Net tokens held ÷ total supply, [0,1]; null when supply is unknown. */
  held_pct_of_supply: number | null;
  /** True when the cohort holds ≤0.5% of what it bought. */
  fully_exited: boolean;
  /** Cohort cumulative buy-side token volume (human-scaled). */
  buy_volume: number;
  /** Cohort net position (Σbuys − Σsells, human-scaled). */
  tokens_held: number;
  /** `swap_only` = token transfers are not applied: a member that transferred out and sold elsewhere still reads as holding. */
  holdings_basis?: "swap_only" | "swap_and_transfers";
}

/**
 * One wallet's CURRENT `balanceOf(token)` read from our own Robinhood Chain
 * node. `unverified` (with a `reason`) never means zero.
 */
export interface RhcBalanceNow {
  status: "verified" | "unverified";
  /** uint256 as a decimal string. */
  balance_raw: string | null;
  decimals: number | null;
  /** balance_raw / 10^decimals, exact decimal string. */
  balance: string | null;
  holding: boolean | null;
  reason: string | null;
}

/** Balance-based held figures of a wallet cohort (one Multicall3 batch). Totals only when `complete`. */
export interface RhcHeldNow {
  source: "rhc_node_balanceOf_latest";
  checked_at: string;
  wallets: number;
  verified_wallets: number;
  holding_wallets: number;
  /** True only when every cohort wallet was read. */
  complete: boolean;
  incomplete_reason: string | null;
  /** Exact uint256 sum; null unless complete. */
  tokens_held_raw: string | null;
  tokens_held: string | null;
  /** RATIO in [0, 1] of total_supply_raw; null unless complete and supply known. */
  held_pct_of_supply: number | null;
  supply_basis: "total_supply_raw" | null;
}

export interface RhcBundleParams {
  /** PRO+: add `held_now` and per-wallet `balance_now` (current balanceOf from our node). */
  include_balances?: boolean;
}

export interface RhcBundleWallet {
  /** Early-buyer rank (1 = first buyer). */
  rank: number;
  /** Buyer wallet (lowercase 0x). */
  wallet: string;
  held_ratio: number | null;
  has_sold: boolean;
  /** Wallet is a tracked RHC KOL. */
  is_kol: boolean;
  /** ULTRA only — historical win-rate [0,1]. */
  win_rate?: number | null;
  /** ULTRA only — bot heuristic from mv_rhc_alpha_wallets. */
  likely_bot?: boolean;
  /** ULTRA only — net position, human-scaled. */
  tokens_held?: number;
  /** Only with include_balances=true: this wallet's current balanceOf(token); unverified never means zero. */
  balance_now?: RhcBalanceNow | null;
}

export interface RhcBundleResponse {
  chain: Chain;
  token_address: string;
  bundle: RhcBundleSummary;
  /** Only with include_balances=true (PRO+): balance-based, next to the swap-derived bundle.* figures. */
  held_now?: RhcHeldNow;
  /** Empty for BASIC; top-10 for PRO; full cohort for ULTRA. */
  wallets: RhcBundleWallet[];
  _rid?: string;
}

// ─── Bundle clusters (/rhc/tokens/{address}/bundles) ─────────────────────────

export type RhcBundleWindow = "1h" | "6h" | "24h";

export interface RhcTokenBundleClustersParams {
  /** Default: "24h". */
  window?: RhcBundleWindow;
  /** Minimum distinct buyers in one block to count as a cluster (3–20). Default: 3. */
  min_wallets?: number;
  /** Max clusters (1–100). Default: 50. */
  limit?: number;
  /** Add `held_now` (current balances) to the 3 most recent clusters. */
  include_balances?: boolean;
}

/** What a cluster's wallets have SOLD since the cluster (followed 7 days after detection). */
export interface RhcBundleClusterExit {
  cluster_id: number;
  followed_until: string;
  wallets_tracked: number;
  wallets_sold: number;
  /** Sold 99 % or more of their cluster buy. */
  wallets_exited: number;
  bought_tokens_raw: string | null;
  sold_tokens_raw: string;
  /** 0..1. */
  sold_pct: number | null;
  realized_eth: number;
  last_sell_at: string | null;
}

export interface RhcBundleCluster {
  block_number: number;
  /** Transactions carrying 3+ of the buyers (weaker on EVM: a 4337 bundler batches unrelated userOps). */
  same_tx_groups: number;
  eth_volume: number | null;
  /** The token's own leg, raw uint256 as a decimal string. */
  token_volume_raw: string | null;
  at: string;
  minutes_after_launch: number | null;
  /** launch = within 5 minutes of launch_at. */
  phase: "launch" | "later" | "unknown";
  wallet_count: number;
  /** Buyers with no earlier buy of this token. */
  new_wallets: number;
  /** At most 50. */
  wallets: string[];
  /** Only with include_balances=true, on the 3 most recent clusters. */
  held_now?: RhcHeldNow;
  /** null = not followed by the exit ledger. */
  exit: RhcBundleClusterExit | null;
}

export interface RhcTokenBundleClustersResponse {
  chain: Chain;
  token_address: string;
  window: string;
  min_wallets: number;
  launch_at: string | null;
  summary: {
    cluster_count: number;
    launch_clusters: number;
    later_clusters: number;
    latest_cluster_at: string | null;
    largest_cluster_wallets: number;
    /** Window baseline (null when no cluster was found). */
    baseline: Record<string, unknown> | null;
  };
  clusters: RhcBundleCluster[];
  /** Only with include_balances=true. */
  held_now_clusters?: number;
  exit_tracking: "ok" | "unavailable" | "error";
  exit_note?: string;
  note?: string;
  _rid?: string;
}

// ─── Bundle share (/rhc/tokens/{address}/bundle-share) ───────────────────────

export interface RhcTokenBundleShareParams {
  /** Which later clusters to include (the launch bundle is always included). Default: "24h". */
  window?: RhcBundleWindow;
  /** 3–20. Default: 3. */
  min_wallets?: number;
}

export interface RhcTokenBundleShareResponse {
  chain: Chain;
  token_address: string;
  window: string;
  min_wallets: number;
  /** RATIO in [0, 1]: share of supply held now by every bundle wallet. Null unless every wallet was read. */
  bundled_pct_of_supply_now: number | null;
  /** `launch_cohort_only` = the cluster function was unavailable; only the launch bundle is counted. */
  scope: "launch_and_clusters" | "launch_cohort_only";
  clusters_status: "ok" | "unavailable" | "timeout" | "error";
  /** True only when every coordinated buy cluster in the window was read: `clusters_status` ok AND fewer than `clusters_limit` clusters came back. When false (`held_now.incomplete_reason` `clusters_truncated`, or `scope` `launch_cohort_only`), `bundled_pct_of_supply_now` is null. */
  clusters_complete: boolean;
  /** Most clusters read per request (200). A response with this many clusters is treated as possibly truncated. */
  clusters_limit: number;
  /** What `bundled_pct_of_supply_now` measures (2026-11-11): the broad same-block heuristic on Robinhood Chain. */
  bundled_pct_basis?: "same_slot_heuristic" | "same_block_heuristic";
  /** The STRICT measure, a proven lower bound (2026-11-11). Always null on Robinhood Chain (`strict_bundle.status` `not_supported`); never 0 for unknown. */
  strict_bundle_pct_of_supply_now?: number | null;
  /** How the strict measure was computed. */
  strict_bundle?: RhcStrictBundle;
  wallets: {
    total: number;
    launch_cohort_wallets: number;
    cluster_wallets: number;
    overlap: number;
    clusters_counted: number;
    verified: number;
    holding: number;
    max: number;
  };
  held_now: RhcHeldNow;
  /** Cached 30 s per token. */
  as_of: string;
  note?: string;
  _rid?: string;
}

/** `strict_bundle` on bundle-share: how the strict (proven lower bound) measure was computed. */
export interface RhcStrictBundle {
  definition?: "launch_bundle_plus_same_transaction_buyers";
  basis?: "proven_lower_bound";
  funding_evidence_since?: string;
  /** `not_supported` = no strict evidence on this chain (always, on Robinhood Chain). */
  status?: "ok" | "unavailable" | "timeout" | "error" | "not_supported";
  complete?: boolean;
  incomplete_reason?: string | null;
  wallets?: {
    total?: number | null;
    launch_cohort_wallets?: number | null;
    linked_cluster_wallets?: number | null;
    verified?: number | null;
    holding?: number | null;
  };
  evidence?: {
    same_transaction_wallets?: number;
    identical_amount_wallets?: number | null;
    funding_link_wallets?: number | null;
  } | null;
  funding_context?: {
    strict_wallets_with_funding_link_to_strict?: number;
    funding_evidence_since?: string;
  } | null;
  tokens_held_raw?: string | null;
  held_pct_of_supply?: number | null;
  note?: string;
}

// ─── KOL trades on one token (/rhc/tokens/{address}/kol-trades) ──────────────

export interface RhcTokenKolTradesParams {
  /** 1–200. Default: 100 (BASIC is clamped to 20). */
  limit?: number;
  action?: TradeAction;
  /** Only trades strictly after this ISO time. */
  since?: string;
  /** `next_cursor` from the previous page. */
  cursor?: string;
  /** Only this KOL address (0x). */
  kol?: string;
  /** PRO+: current balanceOf(token) per KOL address on the page, from our node. */
  include_balances?: boolean;
}

export interface RhcTokenKolTrade {
  id: string;
  kol_name: string | null;
  kol_twitter: string | null;
  evm_address: string;
  action: TradeAction;
  eth_amount: number | null;
  token_amount: number | null;
  price_usd_at_trade: number | null;
  market_cap_usd_at_trade: number | null;
  dex: string | null;
  tx_hash: string;
  log_index: number | null;
  block_number: number | null;
  traded_at: string;
}

export interface RhcTokenKolTradesResponse {
  chain: Chain;
  token_address: string;
  trades: RhcTokenKolTrade[];
  count: number;
  /** Distinct KOL addresses on this page. */
  kols_on_page: number;
  next_cursor: string | null;
  /** Exact (limit + 1 probe). */
  has_more: boolean;
  note?: string;
  /** Only with include_balances=true. A failed read is `unverified`, never zero. */
  balances?: {
    source: "rhc_node_balanceOf_latest";
    checked_at: string | null;
    by_wallet: Record<string, RhcBalanceNow>;
    summary: { wallets: number; verified: number; holding: number; zero: number; unverified: number };
  };
  _rid?: string;
}

// ─── Top traders (/rhc/tokens/{address}/top-traders) ─────────────────────────

export interface RhcTopTradersParams {
  /** Rows to return. Capped at 50 on PRO, 200 on ULTRA/BUSINESS. Default: 50. */
  limit?: number;
  /** Page offset (0–10000). Default: 0. */
  offset?: number;
  /**
   * Opt this request in to the async FIFO outcome (sent as `async=true`, the
   * query form of `Prefer: respond-async`) when the server offers it. A FIFO
   * computation that misses the interactive budget is then queued and answered
   * `fifo_status: "pending"` with `fifo_job`; poll it with `tokens.fifoJob()`.
   * `async_status` in the response says what happened. Key mode only.
   */
  respondAsync?: boolean;
}

export interface RhcTopTrader {
  /** Trader address (lowercase 0x). */
  trader_eoa: string;
  buy_eth: number | null;
  sell_eth: number | null;
  /**
   * REALIZED ETH flow: sell_eth − buy_eth. This is NOT PnL — it does not value
   * the trader's remaining bag, so a wallet that bought and still holds ranks
   * last. For FIFO cost-basis PnL use `wallet.pnl()`.
   */
  net_eth: number | null;
  trades: number;
  last_trade_at: string | null;
  /** Mean market cap (USD) at the time of this trader's trades. */
  avg_trade_mc: number | null;
  /** Wallet-level historical win-rate [0,1]. */
  win_rate: number | null;
  likely_bot: boolean | null;
  is_known_kol: boolean | null;
  /** Null when the KOL is tracked but has no name recorded. */
  kol_name: string | null;
  /** Trader's net across ALL tokens, for context. */
  wallet_net_eth: number | null;
  wallet_tokens: number | null;
  /** Dump-cluster cohort count; >0 means a recycled dumper. */
  dump_cohorts: number | null;
  /** 1–20 when this trader was among the token's earliest buyers. */
  early_buyer_rank: number | null;
  /**
   * FIFO realized PnL on this token (same method as `wallet.pnl()`; window =
   * the token's whole stored history). Open lots are not valued. Null when
   * `fifo_status` is not `ok`.
   */
  fifo?: RhcTopTraderFifo | null;
  /**
   * Applies only to `fifo.realized_pnl_eth`: `complete` = every included sell has
   * an observed cost and no trade is unpriced or unsized; `partial` = some profit
   * is unknown; `unavailable` = no FIFO row was returned. Not a grade of the
   * cashflow ranking.
   */
  pnl_coverage?: "complete" | "partial" | "unavailable";
  /** Evidence class of the FIFO cost basis: `verified` / `inferred` / `unknown` (no FIFO block). */
  cost_basis_evidence?: "verified" | "inferred" | "unknown";
  /** This route never reads balances, so the current holding is `unknown` here. */
  holding_evidence?: "unknown";
}

export interface RhcTopTraderFifo {
  realized_pnl_eth: number;
  /** realized / matched cost basis; null when nothing was matched. */
  roi: number | null;
  cost_basis_matched_eth: number;
  bought_eth: number;
  sold_eth: number;
  /** Tokens sold without an earlier observed buy; excluded from realized PnL. */
  unmatched_sell_tokens: number;
  /** True when unmatched_sell_tokens is 0. */
  cost_basis_complete: boolean;
  /** FIFO-open quantity. NOT a verified balance. */
  fifo_open_tokens: number;
  open_cost_basis_eth: number;
  sized_trades: number;
  unpriced_trades: number;
  unsized_trades: number;
}

export interface RhcTopTradersResponse {
  chain: Chain;
  token_address: string;
  traders: RhcTopTrader[];
  count: number;
  limit: number;
  offset: number;
  has_more: boolean;
  /** States the net_eth semantics explicitly. */
  metric: string;
  /** Ordering is observed cashflow, not FIFO PnL. */
  ranking_metric?: "net_eth_flow";
  /** Method of the per-trader `fifo` block. */
  cost_method?: "fifo";
  /**
   * `ok` = computed; `unavailable` / `timeout` / `error` = every `fifo` is null.
   * With the async outcome: `pending` = queued (see `fifo_job`; repeat the same
   * request or poll `tokens.fifoJob()`), `failed` = the queued computation failed.
   * `pending` / `failed` never carry FIFO rows (null, never zero). The ranking
   * never depends on it.
   */
  fifo_status?: "ok" | "unavailable" | "timeout" | "error" | "pending" | "failed";
  /** Async outcome only. `live` = computed for this response; `async_job` = a stored result computed at `fifo_as_of`. Null when no FIFO rows were returned. */
  fifo_source?: "live" | "async_job" | null;
  /** Async outcome only. When the FIFO numbers were computed (an `async_job` result is at most 10 minutes old). */
  fifo_as_of?: string | null;
  /** Async outcome only. The queued computation for this exact token + wallet page (idempotent `job_key`). */
  fifo_job?: RhcTopTradersFifoJob | null;
  /**
   * Only on a request that opted in (`respondAsync`) while the opt-in is offered.
   * `applied` = answered by the async outcome; `capacity_refused` = the queue is
   * busy, nothing was queued and this is the synchronous answer; `not_applied` =
   * answered synchronously.
   */
  async_status?: "applied" | "capacity_refused" | "not_applied";
  /** Only with `async_status: "capacity_refused"`: why the queue refused. */
  async_capacity_reason?: "queue_busy" | "queue_slow" | "worker_stale" | "queue_unobservable" | "queue_full";
  fifo_note?: string;
  /** Interim attribution disclosure (pre-2026-07-18 history not reflected). */
  attribution?: RhcAttributionNote;
  /** Data-contract evidence for this answer (`rhc-top-traders.v1`). */
  data_contract?: RhcTopTradersDataContract;
  _rid?: string;
}

/** `data_contract` on top-traders: assembly time, ranking-source freshness, FIFO method and holdings evidence. */
export interface RhcTopTradersDataContract {
  version?: string;
  /** When this response was assembled. Not the freshness of any source: see `source_as_of`. */
  assembled_at?: string;
  source_as_of?: string | null;
  source_as_of_evidence?: RhcEvidence;
  ranking?: {
    method?: "net_eth_flow";
    source?: string;
    source_cursor?: string | null;
    source_cursor_evidence?: RhcEvidence;
    evidence?: RhcEvidence;
  };
  fifo?: {
    method?: string;
    /** Changes only when the FIFO semantics change. */
    method_version?: number;
    source?: string;
    window?: string;
    /** Same value as the top-level `fifo_status`. */
    status?: string;
  };
  coverage?: { attributed_only?: boolean; attribution_complete_from?: string | null };
  holdings?: { evidence?: "unknown"; note?: string };
}

/** `fifo_job` on a top-traders answer: the queued FIFO computation for this token + wallet page. */
export interface RhcTopTradersFifoJob {
  /** Pass to `tokens.fifoJob()`. Format `rfj1_` + 32 hex. */
  job_key: string;
  status: "pending" | "ready" | "failed";
  requested_at: string | null;
  completed_at: string | null;
  /** A ready or failed result is discarded after this; the next request queues a fresh computation. */
  expires_at: string | null;
  /** Set while pending. */
  retry_after_seconds: number | null;
}

// ─── Async top-traders FIFO job (/rhc/fifo-jobs/{job_key}) ───────────────────

/**
 * Job state. Only `ready` is complete. `pending` (HTTP 202) = queued or
 * computing; `failed` = gave up, terminal until `expires_at`; `expired` = past
 * its 10-minute lifetime; `unknown` = no such job (never registered, or pruned
 * after 24 hours).
 */
export type RhcFifoJobStatus = "pending" | "ready" | "failed" | "expired" | "unknown";

export interface RhcFifoJobResponse {
  chain: Chain;
  job_key: string;
  status: RhcFifoJobStatus;
  /** True only for `ready`. */
  complete: boolean;
  requested_at: string | null;
  completed_at: string | null;
  expires_at: string | null;
  /** Set only while `pending`. */
  retry_after_seconds: number | null;
  /** When the FIFO numbers were computed (`ready` only). */
  fifo_as_of: string | null;
  fifo_method_version: number;
  /** Empty unless `ready`: an unknown result is never rendered as zero. */
  traders: Array<{ trader_eoa: string; fifo: RhcTopTraderFifo }>;
  count: number;
  fifo_note?: string;
  _rid?: string;
}

// ─── Token intelligence (/rhc/tokens/{address}/intelligence) ─────────────────

/** Panels a terminal can ask for. There is no default set: name every module you render. */
export type RhcTokenIntelligenceModuleId =
  | "snapshot" | "risk" | "buyer_quality" | "holders" | "holder_count" | "flow" | "kol" | "locks" | "top_traders";

/** Per-module outcome; a module without a real answer never carries `data` (a failure is never a zero). */
export type RhcTokenIntelligenceModuleStatus = "ready" | "partial_history" | "unverified" | "unavailable" | "timeout";

export interface RhcTokenIntelligenceParams {
  /**
   * Required. Modules as an array or a comma-separated string. Budget: at most
   * 5 modules and total cost 8 (snapshot 2, risk 2, buyer_quality 2, holders 3,
   * holder_count 1, flow 3, kol 1, locks 1, top_traders 2); over budget is HTTP
   * 400 `include_budget_exceeded` before any read.
   */
  include: readonly RhcTokenIntelligenceModuleId[] | string;
}

export interface RhcTokenIntelligenceModule {
  status: RhcTokenIntelligenceModuleStatus;
  /** Machine reason for any non-ready status (tier_required, not_found, module_timeout, request_deadline, history_not_verified, not_captured, not_reconciled, stale_measurement, not_measured, source_error, ...). */
  reason: string | null;
  /** The source's own timestamp; null when the source gives none. Never the request time. */
  as_of: string | null;
  provenance: {
    source: string;
    chain: string;
    upstream_status: number | null;
    cache: "hit" | "miss" | "none";
  };
  coverage: {
    kind: "point_in_time" | "trade_derived";
    historical_completeness: {
      threshold: "verified_interval";
      observed: "verified" | "not_verified" | "unknown";
      threshold_met: boolean;
    } | null;
  };
  limitations: string[];
  /** The source endpoint's own response body. Absent when the module is unavailable or timed out. */
  data?: Record<string, unknown>;
  /**
   * Present only when the fresh read missed its deadline and the module answers
   * its LAST real measurement: `status` is then `unverified` with reason
   * `stale_measurement` (never `ready`) and `as_of` equals `measured_at`.
   */
  stale?: {
    /** `persisted_measurement` (holder_count only): a stored measurement read after the timeout. */
    served_from: "last_measurement" | "persisted_measurement";
    measured_at: string;
    measured_at_basis: "source_as_of" | "received_at";
    age_seconds: number;
    source?: string;
    refreshing?: boolean;
    refresh_reason?: "module_timeout" | "request_deadline";
    /** null for persisted_measurement. */
    previous_status?: "ready" | "partial_history" | "unverified" | null;
    previous_reason?: string | null;
  };
}

export interface RhcTokenIntelligenceResponse {
  contract_version: 1;
  chain: "robinhood-chain";
  chain_id: 4663;
  /** Lowercased 0x address. */
  address: string;
  address_format: "evm_hex";
  native_asset: "ETH";
  requested: RhcTokenIntelligenceModuleId[];
  /** Response assembly time, NOT an observation time (each module has its own `as_of`). */
  generated_at: string;
  budget: {
    cost_used: number;
    cost_limit: number;
    max_modules: number;
    source_reads: number;
    module_timeout_ms: number;
    request_deadline_ms: number;
    concurrency: number;
    [key: string]: unknown;
  };
  /** Count of modules per status. */
  summary: Partial<Record<RhcTokenIntelligenceModuleStatus, number>>;
  /** Only the requested modules are present. */
  modules: Partial<Record<RhcTokenIntelligenceModuleId, RhcTokenIntelligenceModule>>;
  _rid?: string;
}

// ─── Cohort flow (/rhc/tokens/{address}/flow) ────────────────────────────────

export type RhcFlowWindow = "1h" | "6h" | "24h" | "7d";

/**
 * Cohorts are mutually exclusive and assigned by a priority ladder in this
 * order. `smart_money` is derived (win-rate ≥ 0.5 and net positive), not a
 * stored label. `unprofiled` is a real answer — the trader has not met the
 * reputation thresholds. There is no `fresh_wallet` cohort because Robinhood
 * Chain stores no wallet-level first-seen.
 */
export type RhcFlowCohortName =
  | "kol"
  | "bot"
  | "dump_cluster"
  | "early_buyer"
  | "unprofiled"
  | "smart_money"
  | "retail";

export interface RhcFlowCohort {
  cohort: RhcFlowCohortName;
  traders: number;
  trades: number;
  buy_eth: number;
  sell_eth: number;
  /** sell − buy. POSITIVE = the cohort DISTRIBUTED; negative = accumulated. */
  net_eth: number;
}

export interface RhcFlowResponse {
  chain: Chain;
  token_address: string;
  window: RhcFlowWindow;
  cohorts: RhcFlowCohort[];
  totals: {
    traders: number;
    trades: number;
    buy_eth: number;
    sell_eth: number;
    net_eth: number;
  };
  sign_convention: string;
  /** Interim attribution disclosure (pre-2026-07-18 history not reflected). */
  attribution?: RhcAttributionNote;
  _rid?: string;
}

// ─── Peak history (/rhc/tokens/{address}/peak-history) ────────────────────────

export type RhcPeakWindow = "24h" | "7d" | "30d" | "all";

export interface RhcPeakHistoryParams {
  /** Curve window. Default: "7d". */
  window?: RhcPeakWindow;
  /** Set "false" to skip the series and return only the peak summary. */
  curve?: "true" | "false";
}

export interface RhcPeakCurvePoint {
  bucket_start: string;
  high_mc_usd: number | null;
  close_mc_usd: number | null;
  close_price_usd: number | null;
  volume_usd: number | null;
  trades: number | null;
  /** Running high-water mark — monotonically non-decreasing by construction. */
  running_peak_mc: number | null;
}

export interface RhcPeakHistoryResponse {
  chain: Chain;
  token_address: string;
  name: string | null;
  symbol: string | null;
  launchpad: string | null;
  is_graduated: boolean | null;
  first_seen_at: string | null;
  current: {
    market_cap_usd: number | null;
    liquidity_usd: number | null;
    last_price_usd: number | null;
    fdv_usd: number | null;
    last_trade_time: string | null;
  };
  peak: {
    /**
     * The stored high-water mark. This is the value every OTHER Robinhood Chain
     * surface keys off (deployer runner-rate, the $40K graduation bar). It is
     * sampled from write batches, so it can UNDERCOUNT an intra-batch spike.
     */
    peak_mc_usd_recorded: number | null;
    peak_mc_at_recorded: string | null;
    /** Max of 1-minute candle highs — trade-level truth, always ≥ recorded. */
    peak_mc_usd_observed: number | null;
    peak_mc_at_observed: string | null;
    /** False when candle history starts after the token did (candles begin 2026-07-15). */
    observed_covers_full_history: boolean;
    pct_of_peak: number | null;
    drawdown_from_peak: number | null;
  };
  curve: {
    window: RhcPeakWindow;
    /** Server-chosen bin size (1m/5m/15m/1h/4h) so the series stays bounded. */
    bucket: string;
    from: string;
    points: RhcPeakCurvePoint[];
    count: number;
    ohlc_history_starts: string | null;
  };
  notes: string;
  _rid?: string;
}

// ─── Risk (/rhc/tokens/{address}/risk) ───────────────────────────────────────

export type RhcProxyKind = "none" | "eip1167_minimal" | "eip1967" | "eip1967_beacon" | "legacy";
/** `none` = no owner function exists at all, which is NOT the same as renounced. */
export type RhcOwnerModel = "none" | "renounced" | "eoa" | "contract";
export type RhcSellable = "yes" | "no" | "unknown";
export type RhcLpCustody = "burned" | "locked" | "at_risk" | "unknown";

export interface RhcRiskResponse {
  chain: Chain;
  token_address: string;
  /** Computed live at the chain head — never cached. */
  checked_at: string;
  code_size: number;
  is_contract: boolean;
  proxy: {
    kind: RhcProxyKind;
    implementation: string | null;
    admin: string | null;
    /** False for eip1167_minimal — the target is baked into immutable code. */
    upgradeable: boolean;
  };
  owner: { model: RhcOwnerModel; address: string | null };
  capabilities: {
    can_mint: boolean;
    can_pause: boolean;
    has_access_control: boolean;
    selectors_found: string[];
  };
  liquidity: {
    primary_pool: string | null;
    dex: string | null;
    /** Read only for uniswap-v2; v3/v4 LP sits in an NFT and reports "unknown". */
    lp_custody: RhcLpCustody;
    lp_burned_pct: number | null;
  };
  /** Simulated live through the router with state overrides. */
  sellability: { sellable: RhcSellable; reason: string | null };
  flags: string[];
  /** 0–100, conservative. Absence of evidence is not evidence of safety. */
  score: number | null;
  coverage: { model: string; note: string };
  /** Present only when the server flag RHC_TAX_SIM is on (not enabled yet). Same as `taxes.buy_tax_bps`; null = not measured, never 0 by default. */
  buy_tax_bps?: number | null;
  /** Present only when RHC_TAX_SIM is on. Same as `taxes.sell_tax_bps`; 10000 = a sell delivers nothing to the pair. */
  sell_tax_bps?: number | null;
  /** Present only when RHC_TAX_SIM is on: buy and sell tax measured on the token's own venue at one pinned block. */
  taxes?: RhcTokenTaxes;
  _rid?: string;
}

export type RhcTaxStatus = "measured" | "declared" | "unknown" | "not_assessed";

/** One side (buy or sell) of `taxes`. Every key is always present. */
export interface RhcTaxSide {
  status: RhcTaxStatus;
  tax_bps: number | null;
  basis: "simulated" | "declared_onchain" | null;
  /** The declared on-chain rate when one was read (today only Flap tokens). */
  declared: { tax_bps: number; contract: string; helper: string | null; block: number } | null;
  /** Simulation and declaration disagree by more than 50 bps: the side is unknown and tax_bps null. */
  conflict: { simulated_tax_bps: number; declared_tax_bps: number } | null;
  amount_in_raw: string | null;
  amount_received_raw: string | null;
  estimated_weth_raw: string | null;
  /** Fee the ROUTE took (a uniswap-v4 hook or a launchpad curve), outside the token's own tax. */
  route_fee_bps: number | null;
  route_fee_source: { kind: "uniswap_v4_hook" | "launchpad_fee"; address: string } | null;
  reason: string | null;
  /** Optional (2026-11-26): set when this side was measured from a swap by a fresh synthetic wallet. */
  wallet_scope?: "synthetic_fresh_wallet";
}

/** `taxes` on token risk. Every key is always present when the block is. */
export interface RhcTokenTaxes {
  status: RhcTaxStatus;
  buy_tax_bps: number | null;
  sell_tax_bps: number | null;
  venue: string | null;
  pool: string | null;
  block: number | null;
  method: "eth_simulateV1_router_swap" | "onchain_declaration";
  buy: RhcTaxSide;
  sell: RhcTaxSide;
  reason: string | null;
}

// ─── Holders (/rhc/tokens/{address}/holders) ─────────────────────────────────

export interface RhcHoldersParams {
  /** Rows to return. Capped at 50 on PRO, 200 on ULTRA/BUSINESS. Default: 50. */
  limit?: number;
  /** Page offset (0–10000). Default: 0. */
  offset?: number;
  /** Keyset cursor: the previous page's `next_after`, unchanged. Supersedes offset. */
  after?: string;
  /** Add per-holder `wallet_flags` + top-level `wallet_flags_meta` (current page only). */
  include_wallet_flags?: boolean;
}

/** Per-holder labels from MadeOnSol's indexed wallet populations. `false`/`null` with `label_coverage[x].evaluated: false` is insufficient evidence, not a verified negative. */
export interface RhcHolderWalletFlags {
  /** Always null on Robinhood Chain (no sniper classifier). */
  is_sniper: boolean | null;
  /** Always null on Robinhood Chain (no wallet-level bundler classifier). */
  is_bundler: boolean | null;
  is_kol: boolean;
  is_alpha_tracked: boolean;
  likely_bot: boolean | null;
  is_dumper: boolean;
  dump_cluster_as_of: string | null;
  label_coverage: Record<string, { evaluated: boolean; reason: string }>;
}

export interface RhcHolder {
  holder: string;
  /** Raw uint256 as a decimal STRING — never a number; these exceed 2^53. */
  balance: string;
  /** balance / non-burned supply (pools INCLUDED), [0,1]; null on burn rows. Not the concentration basis: use share_of_circulating. */
  share: number | null;
  /** balance / total folded supply (pools and burns included), [0,1]. */
  share_of_supply?: number | null;
  /** balance / circulating supply (pools and burns excluded), [0,1]: the basis of concentration.top1_share. Null on pool and burn rows. */
  share_of_circulating?: number | null;
  last_block: number | null;
  is_pool: boolean;
  is_burn: boolean;
  is_deployer: boolean;
  /** Only with include_wallet_flags=true; null for pools/burns or unavailable sources. */
  wallet_flags?: RhcHolderWalletFlags | null;
}

/**
 * One holder-growth window (1h / 24h / 7d) on `RhcHoldersResponse.holder_growth`.
 * Every count is null when the window could not be resolved (the chain had no
 * ingested trades in it). Pools and burn addresses are excluded from all counts.
 */
export interface RhcHolderGrowthWindow {
  /** Lowest block observed at-or-after now()−window (from our trade ingest, ~10 blocks/s). */
  cutoff_block: number | null;
  /** Addresses whose FIRST Transfer of this token landed at-or-after cutoff_block (any current balance). */
  entered: number | null;
  /** entered ∩ balance > 0. */
  entered_still_holding: number | null;
  /** Pre-existing holders whose last Transfer in the window left them at zero. */
  exited: number | null;
  /** entered_still_holding − exited ≈ change in holder_count over the window. */
  net: number | null;
}

export interface RhcHoldersResponse {
  chain: Chain;
  token_address: string;
  /**
   * TRUE only when the reconstructed supply equals on-chain totalSupply() at a
   * pinned block. Check this before relying on the numbers.
   */
  verified: boolean;
  unverified_reason: string | null;
  /** Plain-language denominator of each per-holder ratio (share, share_of_supply, share_of_circulating) and the burn addresses. */
  share_basis?: Record<string, unknown>;
  holders: RhcHolder[];
  count: number;
  /** Only with include_wallet_flags=true. */
  wallet_flags_meta?: { status: "available" | "partial" | "unavailable"; rule_version?: string; note?: string; [key: string]: unknown };
  limit: number;
  offset: number;
  has_more: boolean;
  /** Keyset cursor for the next page (pass as `after`); null on the last page. */
  next_after?: string | null;
  /** Echo of the `after` cursor this page was read from. */
  after?: string | null;
  /** Pools and burns are EXCLUDED from the circulating denominator. */
  concentration: {
    holder_count: number | null;
    circulating: string | null;
    top1_share: number | null;
    top10_share: number | null;
    top50_share: number | null;
    hhi: number | null;
    pool_held_pct: number | null;
    burned_pct: number | null;
    deployer_pct: number | null;
  } | null;
  /**
   * Entered / exited holders per window, read from the Transfer-log fold
   * (first_seen_block + last_block, zero-balance rows retained). Possible only
   * because history is retained — the Solana census cannot answer this.
   * Top-level null only if the growth read failed; a single window is null when
   * the chain had no ingested trades in it (cutoff unresolvable).
   */
  holder_growth: {
    "1h": RhcHolderGrowthWindow | null;
    "24h": RhcHolderGrowthWindow | null;
    "7d": RhcHolderGrowthWindow | null;
    note: string;
  } | null;
  /**
   * 2026-10: per-token history continuity of the Transfer-log fold. Present only
   * when the server's coverage read is enabled. `verified_interval` = fold proven
   * continuous from the token's birth and reconciled; `recovery_pending` = a
   * repair is rebuilding it; `partial_history` = folded only while tracked, a
   * re-entry gap, a failed/non-standard token, or the coverage read failed
   * (`reason` says which). `reconciliation.recon_ok` alone is NOT proof of
   * correct individual balances.
   */
  history_coverage?: RhcHolderHistoryCoverage;
  reconciliation: {
    recon_ok: boolean;
    recon_supply: string | null;
    chain_supply: string | null;
    recon_block: number | null;
    checked_at: string | null;
  } | null;
  source: {
    method: string;
    scanned_to_block: number | null;
    backfill_complete: boolean;
    last_sweep_at: string | null;
    note: string;
  };
  /** Data contract (`rhc-holders.v1`). Absent on older servers. */
  data_contract?: RhcDataContract;
  _rid?: string;
}

// ─── Deployer leaderboard (/rhc/deployer-hunter/leaderboard) ─────────────────

export type RhcDeployerSort =
  | "graduation_rate"
  | "runner_rate"
  | "tokens_deployed"
  | "best_peak_mc_usd"
  | "last_deploy_at"
  // Deployer Hunter v2 sorts; a pre-v2 name is mapped (see `sort_requested` / `sort_note`).
  | "recent_rate"
  | "lifetime_rate"
  | "organic_runners"
  | "resolved_launches"
  | "survival_1h_rate"
  | "independent_traders_median";

export interface RhcDeployerLeaderboardParams {
  /** Ordering (all descending, NULLs last). Default: "graduation_rate". */
  sort?: RhcDeployerSort;
  /** Filter to one reputation tier. */
  tier?: DeployerTier;
  /** Minimum tokens deployed (1–100000). Default: 3. */
  min_tokens?: number;
  /** Max results (1–50). Default: 20. */
  limit?: number;
  /** Page offset (0–10000). Default: 0. */
  offset?: number;
}

export interface RhcDeployerLeaderboardRow {
  /** Deployer wallet (lowercase 0x). */
  deployer_address: string;
  tokens_deployed: number;
  /** Tokens that reached a $40K+ peak MC (the graduation milestone). */
  graduated: number;
  /** graduated ÷ tokens_deployed. */
  graduation_rate: number;
  /** Tokens that peaked ≥ $100K MC. */
  runners: number;
  /** runners ÷ tokens_deployed. */
  runner_rate: number;
  /** All-time-high MC across all their tokens. */
  best_peak_mc_usd: number | null;
  launchpads: string[];
  first_deploy_at: string | null;
  last_deploy_at: string | null;
  /** Scored on `runner_rate` + 24h of deployer history — NOT on `graduation_rate` (only `spammer` still keys off that). */
  tier: DeployerTier;
  // Deployer Hunter v2 fields (absent in a v1 response):
  rule_version?: string | null;
  /** Launches at least 24 h old whose outcome is resolved. */
  resolved_launches?: number | null;
  /** Organic durable runners among the resolved launches. */
  organic_runners?: number | null;
  recent_rate?: number | null;
  lifetime_rate?: number | null;
  recent_resolved?: number | null;
  recent_organic?: number | null;
  recent_results?: RhcDeployerRecentResult[] | null;
  survival_1h_rate?: number | null;
  survival_sample?: number | null;
  independent_traders_median?: number | null;
  manipulation_status?: "none" | "suspected" | "manipulated" | null;
  /** 0–1. */
  manipulation_confidence?: number | null;
  confidence?: "high" | "medium" | "low" | null;
  unsafe_recent_share?: number | null;
  cohort_7777_share?: number | null;
  instant_bundled_share?: number | null;
  history_days?: number | null;
  coverage?: Record<string, unknown> | null;
  computed_at?: string | null;
  tier_reasons?: string[] | null;
}

/** One recent launch on a v2 leaderboard row. */
export interface RhcDeployerRecentResult {
  token?: string;
  organic?: boolean | null;
  peak_mc_usd?: number | null;
  survived_1h?: boolean | null;
}

export interface RhcDeployerLeaderboardResponse {
  chain: Chain;
  deployers: RhcDeployerLeaderboardRow[];
  /** v2 only. */
  rule_version?: string;
  /** v2 only: the sort applied. */
  sort?: string;
  /** v2 only: present when a pre-v2 sort name was mapped. */
  sort_requested?: string;
  /** v2 only. */
  sort_note?: string;
  /** Filtered deployer count. */
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
  _rid?: string;
}

// ─── Deployer profile (/rhc/deployer-hunter/{address}) ───────────────────────

export interface RhcDeployerReputation {
  deployer_address: string;
  tokens_deployed: number;
  curve_tokens: number;
  graduated: number;
  bonding_rate: number | null;
  runners: number;
  runner_rate: number;
  best_peak_mc_usd: number | null;
  launchpads: string[];
  first_deploy_at: string | null;
  last_deploy_at: string | null;
  tier: DeployerTier;
}

export interface RhcDeployerToken {
  address: string;
  symbol: string | null;
  name: string | null;
  launchpad: string | null;
  is_graduated: boolean | null;
  graduated_at: string | null;
  graduated_pool: string | null;
  first_seen_at: string | null;
  /** Live market cap. */
  market_cap_usd: number | null;
  /** All-time-high MC observed since ingestion. */
  peak_mc_usd: number | null;
  peak_mc_at: string | null;
}

export interface RhcDeployerProfileResponse {
  chain: Chain;
  /** False if this wallet has never deployed a tracked token (deployer is then null). */
  is_deployer: boolean;
  address: string;
  deployer: RhcDeployerReputation | null;
  /** Up to 50 most recent tokens by this deployer. */
  recent_tokens: RhcDeployerToken[];
  /** Rows returned (capped at 50) — the true total is deployer.tokens_deployed. */
  recent_tokens_count: number;
  _rid?: string;
}

// ─── Deployer trajectory (/rhc/deployer-hunter/{address}/trajectory) ─────────

/**
 * Compact reputation row echoed by the trajectory / tokens routes.
 *
 * `tier` rides `runner_rate` (the $100K bar) and requires 24h of deployer history
 * (migrations 267 + 269). `graduation_rate` still means the $40K bar and is still
 * returned, but it no longer sets the tier — only `spammer` still keys off it.
 */
export interface RhcDeployerSummary {
  deployer_address: string;
  tokens_deployed: number;
  /** Tokens that reached a $40K+ peak MC. */
  graduated: number;
  graduation_rate: number;
  /** Tokens that peaked ≥ $100K MC — the metric the tier is scored on. */
  runners: number;
  runner_rate: number;
  tier: DeployerTier;
}

/** Trailing run in the deployer's chronological launch history. */
export interface RhcDeployerStreak {
  type: "bond" | "fail" | "none";
  count: number;
}

/** A 10-launch window of the rolling success curve. */
export interface RhcDeployerRollingRate {
  /** 1-based index of the last launch in the window. */
  window_end: number;
  /** Share of the window that graduated, 0–1. */
  bond_rate: number;
}

export interface RhcDeployerStretch {
  start_index: number;
  end_index: number;
  bond_rate: number;
}

export interface RhcDeployerTrajectory {
  current_streak: RhcDeployerStreak;
  longest_bond_streak: number;
  longest_fail_streak: number;
  /** Rolling 10-launch success rates, oldest window first. Empty below 10 launches. */
  rolling_bond_rates: RhcDeployerRollingRate[];
  /** Most recent rolling window vs the lifetime rate (±0.05 band). */
  trend: "improving" | "declining" | "stable";
  avg_days_between_deploys: number | null;
  /** Launches burned between a miss and the next hit. */
  avg_recovery_tokens: number | null;
  best_stretch: RhcDeployerStretch | null;
  worst_stretch: RhcDeployerStretch | null;
  total_tokens_analyzed: number;
}

export interface RhcDeployerTrajectoryResponse {
  chain: Chain;
  /** False if this wallet has never deployed a tracked token (deployer + trajectory are then null). */
  is_deployer: boolean;
  address: string;
  deployer: RhcDeployerSummary | null;
  /** States what the `bond` wording actually counted — "graduated ($40K+ peak market cap)". */
  success_metric?: string;
  trajectory: RhcDeployerTrajectory | null;
  /** True when the 500-token analysis cap was hit — the curve is partial. */
  truncated?: boolean;
  _rid?: string;
}

// ─── Deployer launch history (/rhc/deployer-hunter/{address}/tokens) ─────────

export type RhcDeployerTokensSort = "first_seen_at" | "peak_mc_usd";

export interface RhcDeployerTokensParams {
  /** Page size (1–100). Default: 50. */
  limit?: number;
  /** Page offset (0–10000). Default: 0. */
  offset?: number;
  /** Ordering. Default: "first_seen_at" (newest first). `peak_mc_usd` sorts the fetched PAGE only. */
  sort?: RhcDeployerTokensSort;
  /** Add `launches_24h`: distinct launches observed in our index over a rolling 24 h window. */
  include_launches_24h?: boolean;
}

/** Launches observed in OUR index over a UTC rolling 24 h window. Not a chain-complete count; `count` is null (never 0) unless `status` is `observed`. */
export interface RhcLaunches24h {
  window_start: string;
  window_end: string;
  count: number | null;
  status: "observed" | "source_unavailable" | "over_budget" | "source_incomplete" | "untracked_deployer";
  completeness: "indexed_observations_only";
  provenance: string;
  row_cap_per_source: number;
  source_rows: { bonded: number; pending: number };
}

/** One launch in a deployer's paginated history. */
export interface RhcDeployerTokenRow {
  address: string;
  symbol: string | null;
  name: string | null;
  launchpad: string | null;
  /** How the deployer was attributed for this token. */
  deployer_source: string | null;
  is_graduated: boolean | null;
  graduated_at: string | null;
  first_seen_at: string | null;
  market_cap_usd: number | null;
  peak_mc_usd: number | null;
  peak_mc_at: string | null;
  liquidity_usd: number | null;
}

export interface RhcDeployerTokensResponse {
  chain: Chain;
  is_deployer: boolean;
  address: string;
  deployer: RhcDeployerSummary | null;
  tokens: RhcDeployerTokenRow[];
  /** Lifetime launch count (deployer.tokens_deployed), not the page size. */
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
  sort?: RhcDeployerTokensSort;
  /** `page` when sort=peak_mc_usd — that ordering is applied to the fetched page only. */
  sort_scope?: "page";
  /** Only with include_launches_24h=true. */
  launches_24h?: RhcLaunches24h;
  _rid?: string;
}

// ─── Developer activity (/rhc/deployer-hunter/{address}/activity) ────────────

export type RhcDevActivityType = "launch" | "dev_buy" | "dev_sell";

export interface RhcDeployerActivityParams {
  /** 1–200. Default: 100. */
  limit?: number;
  /** Window start (ISO); default 30 days ago, clamped to 90 days. */
  since?: string;
  /** Comma list (or array) of launch, dev_buy, dev_sell. Default: all. */
  types?: string | RhcDevActivityType[];
  /** `next_cursor` from the previous page. */
  cursor?: string;
}

export interface RhcDeployerActivityEvent {
  /** Stable timeline key: t:<trade row id> or l:<token>. */
  id: string;
  type: RhcDevActivityType;
  /** Chain time (launch: first seen). */
  at: string;
  block_number: number | null;
  token_address: string;
  token_symbol: string | null;
  /** `creator` = seen at launch; `pool_creator` = only the first pool's creator is known (weaker). */
  attribution: "creator" | "pool_creator";
  /** launch only. */
  token_name?: string | null;
  /** launch only. */
  launchpad?: string | null;
  /** Dev trades only: equals the `rhc:dev_activity` WS event id. */
  event_id?: string;
  tx_hash?: string;
  log_index?: number | null;
  dex?: string | null;
  eth_amount?: number | null;
  /** Raw uint256 of the token leg, decimal string. */
  token_amount_raw?: string | null;
  price_usd?: number | null;
}

export interface RhcDeployerActivityResponse {
  chain: Chain;
  address: string;
  events: RhcDeployerActivityEvent[];
  count: number;
  summary: { launches: number; dev_buys: number; dev_sells: number };
  next_cursor: string | null;
  has_more: boolean;
  window: { since: string; max_days: number };
  /** An empty timeline is not proof that nothing happened outside these bounds. */
  coverage: {
    tokens_attributed: number;
    tokens_truncated: boolean;
    dev_trades_complete_from: string | null;
    archive_required_before: string | null;
    trades_scanned: number;
    scan_truncated: boolean;
    transfers_included: false;
    linked_wallets_included: false;
  };
  note?: string;
  _rid?: string;
}

// ─── Best tokens (/rhc/deployer-hunter/best-tokens) ──────────────────────────

export type RhcBestTokensPeriod = "24h" | "7d" | "30d" | "all";

export interface RhcBestTokensParams {
  /** Launch window. Default: "7d". */
  period?: RhcBestTokensPeriod;
  /** Max tokens (1–50). Default: 10. */
  limit?: number;
}

export interface RhcBestToken {
  address: string;
  symbol: string | null;
  name: string | null;
  launchpad: string | null;
  first_seen_at: string | null;
  is_graduated: boolean | null;
  market_cap_usd: number | null;
  peak_mc_usd: number | null;
  peak_mc_at: string | null;
  liquidity_usd: number | null;
  /** The reputable deployer behind the launch. */
  deployer: {
    address: string;
    tier: "elite" | "good";
    graduation_rate: number;
    runner_rate: number;
    tokens_deployed: number;
  } | null;
}

export interface RhcBestTokensResponse {
  chain: Chain;
  /** Ranked by peak MC, highest first. */
  tokens: RhcBestToken[];
  period: RhcBestTokensPeriod;
  limit: number;
  /** Size of the elite+good population the ranking drew from. */
  reputable_deployers: number;
  /** Launches considered before ranking. */
  candidates_scanned?: number;
  /** True when the 1000-candidate scan cap was hit — the top-N is drawn from the most RECENT launches. */
  truncated?: boolean;
  _rid?: string;
}

// ─── Deployer stats (/rhc/deployer-hunter/stats) ─────────────────────────────

export interface RhcDeployerStatsResponse {
  chain: Chain;
  total_deployers: number;
  total_tokens: number;
  /** elite + good. */
  reputable_deployers: number;
  by_tier: Record<string, { deployers: number; tokens: number }>;
  /** Share of all indexed tokens deployed by spammers, 0–1. */
  spam_token_share: number | null;
  alerts_24h: number;
  alerts_7d: number;
  /** The thresholds actually in force — elite/good ride runner_rate + 24h of history, spammer keys off graduation_rate. */
  tier_rules: Record<string, string>;
  /** "peak market cap >= $40,000". */
  graduation_definition: string;
  /** "peak market cap >= $100,000". */
  runner_definition: string;
  /** Deployer Hunter v2 only. */
  rule_version?: string;
  /** Deployer Hunter v2 only: the success event the tiers are earned on. */
  organic_runner_definition?: string;
  _rid?: string;
}

// ─── Deployer alerts (/rhc/deployer-hunter/alerts) ───────────────────────────

export type RhcAlertType = "new_deploy" | "graduated";
/** RHC alert priorities — no `low`, unlike Solana. */
export type RhcAlertPriority = "high" | "medium";

export interface RhcDeployerAlertsParams {
  /** Filter on the RESOLVED (read-time) tier, not the snapshot. */
  deployer_tier?: DeployerTier;
  priority?: RhcAlertPriority;
  alert_type?: RhcAlertType;
  /** Filter by launchpad (1–32 chars). */
  launchpad?: string;
  /** Minimum market cap at alert time (USD). */
  min_mc?: number;
  /** Max alerts (1–500). Default: 50 — BASIC/PRO are capped at 50, only ULTRA gets the full limit. */
  limit?: number;
  /** Page offset (0–10000). Default: 0. Ignored when `before` is set. */
  offset?: number;
  /** Poll forward — only alerts with `event_at` strictly newer than this ISO 8601 timestamp. Pass `next_event_at`. */
  since?: string;
  /** LEGACY page back — only alerts strictly older than this ISO 8601 timestamp. Prefer `cursor`. */
  before?: string;
  /** PREFERRED pagination: `next_cursor` from the previous page — opaque strict (event_at, id) keyset. */
  cursor?: string;
  /** Disables the default $100 liquidity gate and returns the raw tape. */
  include_untradeable?: boolean;
}

/** One deployer alert. `tier` is resolved at READ time; `tier_at_alert` is the snapshot taken when it fired. */
export interface RhcDeployerAlert {
  id: string;
  deployer_address: string;
  token_address: string;
  token_symbol: string | null;
  token_name: string | null;
  alert_type: RhcAlertType;
  title: string | null;
  /** Restated at read time in terms of `runner_rate` — the metric that actually sets the tier. */
  message: string | null;
  launchpad: string | null;
  /** The deployer's CURRENT tier, from the live reputation view. */
  tier: DeployerTier | null;
  /** The tier stored when the alert fired. */
  tier_at_alert: DeployerTier | null;
  /** True when the deployer's tier changed since the alert fired. */
  tier_is_stale: boolean;
  mc_at_alert: number | null;
  current_mc_usd: number | null;
  liquidity_usd: number | null;
  /** `v4_virtual_ceiling` = Uniswap v4 virtual-reserve ceiling, not measured TVL. */
  liquidity_basis?: "v4_virtual_ceiling" | "measured";
  priority: RhcAlertPriority;
  is_active: boolean;
  created_at: string;
  event_at: string | null;
  /** Deployer Hunter v2 only: reputation summary at read time (absent in a v1 response). */
  deployer_reputation?: RhcDeployerV2Reputation | null;
  /** Deployer Hunter v2 only: per-launch outcome; null until the token is scored. */
  token_outcome?: RhcDeployerTokenOutcome | null;
}

/** `deployer_reputation` on a v2 deployer alert. */
export interface RhcDeployerV2Reputation {
  tier?: DeployerTier;
  rule_version?: string | null;
  resolved_launches?: number | null;
  organic_runners?: number | null;
  recent_rate?: number | null;
  survival_1h_rate?: number | null;
  survival_sample?: number | null;
  manipulation_status?: "none" | "suspected" | "manipulated" | null;
  confidence?: "high" | "medium" | "low" | null;
}

/** `token_outcome` on a v2 deployer alert. */
export interface RhcDeployerTokenOutcome {
  rule_version?: string | null;
  launched_at?: string | null;
  detected_at?: string | null;
  detected_mc_usd?: number | null;
  detection_delay_s?: number | null;
  resolved?: boolean | null;
  reached_100k?: boolean | null;
  durable_runner?: boolean | null;
  organic_runner?: boolean | null;
  independent_traders?: number | null;
  survived_1h?: boolean | null;
  risk_status?: "safe" | "unsafe" | "unknown" | null;
  manipulation_flags?: string[];
  manipulation_confidence?: number | null;
  confidence?: "high" | "medium" | "low" | null;
}

export interface RhcDeployerAlertsResponse extends FreeTierDelayMeta {
  chain: Chain;
  alerts: RhcDeployerAlert[];
  limit: number;
  offset: number;
  /** Echoes whether the default liquidity gate ran — `liquidity_usd >= $100` or `off (include_untradeable=true)`. */
  tradability_filter: string;
  /** How to read `liquidity_basis`. */
  liquidity_note?: string;
  /** Newest `event_at` on this page — pass back as `since` to poll forward. */
  next_event_at: string | null;
  /** LEGACY: event_at of the last row consumed — pass as `before`. Prefer `next_cursor`. */
  next_before: string | null;
  /** Pass as `cursor` for the next (older) page; null at the end. */
  next_cursor?: string | null;
  /** false only when the candidate feed is exhausted. */
  has_more?: boolean;
  /** Present when a post-filter was applied. */
  scan?: FeedScanInfo;
  /** Age of the newest alert, seconds. */
  data_age_seconds: number | null;
  _rid?: string;
}

// ─── Deployer history (/rhc/deployer-hunter/{address}/history) ───────────────

export interface RhcDeployerHistoryParams {
  /** Page size (1–1000). Default: 100. */
  limit?: number;
  /** Page offset (0–100000). Default: 0. */
  offset?: number;
}

export interface RhcDeployerHistoryResponse {
  chain: Chain;
  is_deployer: boolean;
  address: string;
  deployer: RhcDeployerReputation | null;
  tokens: RhcDeployerToken[];
  /** Exact lifetime launch count. */
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
  _rid?: string;
}

// ─── Recent graduations (/rhc/deployer-hunter/recent-bonds) ──────────────────

export interface RhcRecentBondsParams {
  /** Filter by the token deployer's tier. */
  deployer_tier?: DeployerTier;
  /** Raise the peak-MC floor (USD). Never lowers it below the $40K graduation milestone. */
  min_peak?: number;
  /** Max tokens (1–200). Default: 50. */
  limit?: number;
}

export interface RhcRecentBondToken {
  address: string;
  symbol: string | null;
  name: string | null;
  launchpad: string | null;
  is_graduated: boolean | null;
  deployer_address: string | null;
  deployer_tier: DeployerTier | null;
  first_seen_at: string | null;
  market_cap_usd: number | null;
  peak_mc_usd: number | null;
  peak_mc_at: string | null;
}

export interface RhcRecentBondsResponse {
  chain: Chain;
  /** The milestone that defines a graduation on this chain — 40000 USD peak MC. */
  graduation_mc: number;
  /** Newest peak first. */
  tokens: RhcRecentBondToken[];
  limit: number;
  /** Newest `peak_mc_at` on this page (informational). */
  next_peak_mc_at: string | null;
  _rid?: string;
}

// ─── Alpha wallets (/rhc/alpha-wallets) ──────────────────────────────────────

export type AlphaClassificationFilter = "all" | "human" | "bot" | "smart_money";
export type AlphaIdentityFilter = "all" | "known_kol" | "unknown";
export type AlphaWalletClassification = "bot" | "smart_money" | "trader";
export type AlphaSort =
  | "net_eth"
  | "win_rate"
  | "trades"
  | "tokens"
  | "buy_eth"
  | "memecoin_share"
  | "last_trade_at";
export type SortOrder = "desc" | "asc";

export interface RhcAlphaWalletsParams {
  /** human = not likely_bot; smart_money = human + net_eth ≥ 2 + win_rate ≥ 0.45. Default: "all". */
  classification?: AlphaClassificationFilter;
  /** known_kol = already mapped to a tracked Solana KOL; unknown = net-new RHC smart money. Default: "all". */
  identity?: AlphaIdentityFilter;
  /** Minimum share of trades in launchpad memecoins (0–1). 0.7 ≈ mostly-memecoin traders. */
  min_memecoin_share?: number;
  /** Maximum average market cap traded — filter to low-cap degens. */
  max_avg_mc_usd?: number;
  min_net_eth?: number;
  min_win_rate?: number;
  max_win_rate?: number;
  min_trades?: number;
  min_tokens?: number;
  /** Minimum ETH deployed (whale/size filter). */
  min_buy_eth?: number;
  /** Only wallets that traded within the last N hours (1–720). */
  active_hours?: number;
  /** Sort field. Default: "net_eth". */
  sort?: AlphaSort;
  /** Sort direction. Default: "desc". */
  order?: SortOrder;
  /** Max results (1–100). Default: 25. */
  limit?: number;
  /** Page offset (0–10000). Default: 0. */
  offset?: number;
}

export interface RhcAlphaWallet {
  /** Trader EOA (lowercase 0x). */
  wallet: string;
  classification: AlphaWalletClassification;
  is_known_kol: boolean;
  trades: number;
  tokens: number;
  buy_eth: number;
  sell_eth: number;
  /** Realized net flow (sell − buy). */
  net_eth: number;
  win_rate: number | null;
  /** Share of trades in launchpad memecoins (vs tokenized stocks/stables). */
  memecoin_share: number | null;
  avg_trade_mc_usd: number | null;
  last_trade_at: string | null;
  /**
   * Share of gross ETH extracted from tokens the wallet never bought
   * (deployer/insider dumps). null = never sold. Wallets at ≥ 0.5 are excluded
   * unless `include_zero_cost_dumps=true`.
   */
  zero_cost_share?: number | null;
}

export interface RhcAlphaWalletsResponse {
  chain: Chain;
  wallets: RhcAlphaWallet[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
  /** Interim attribution disclosure (pre-2026-07-18 history not reflected). */
  attribution?: RhcAttributionNote;
  _rid?: string;
}

// ─── Wallet funding evidence (/rhc/wallet/{address}/funding) ─────────────────

export interface RhcWalletFundingParams {
  /** Shared funders per page, 1–20. Default 10. */
  limit?: number;
  /** 0–100. Default 0. */
  offset?: number;
}

/**
 * `ok` with an empty `shared_funders` means no shared funder was OBSERVED
 * within coverage — never that the wallets are independent.
 * `collection_stale`: evidence after `coverage.heartbeat_at` may be missing.
 */
export type RhcFundingStatus =
  | "ok"
  | "partial_coverage"
  | "not_tracked"
  | "collection_disabled"
  | "collection_stale"
  | "not_started";

/** Aggregated transfers of one asset from a funder. Raw amounts are exact integer strings (uint256-safe). */
export interface RhcFundingTransfer {
  /** `"native"` (ETH) or the ERC-20 contract address. */
  asset: string;
  symbol: string | null;
  decimals: number | null;
  /** Exact integer in raw units, as a string. */
  amount_raw: string;
  /** Exact decimal string when decimals are known. */
  amount: string | null;
  transfer_count: number;
  /** Chain block time when resolved, otherwise the collector's observation time. */
  first_seen: string;
  last_seen: string;
  transactions: { tx: string; explorer_url: string }[];
}

export interface RhcSharedFunder {
  funder: string;
  funder_explorer_url: string;
  funder_label: { label: string; category: string; verified: boolean } | null;
  /** Known exchange/service: a common funding source, not a connection signal. */
  service_funder: boolean;
  to_this_wallet: RhcFundingTransfer[];
  connected_wallets: {
    address: string;
    explorer_url: string;
    /** Tracked-set membership (KOL EVM wallet, elite/good deployer, …). */
    tracked_as: string[];
    transfers: RhcFundingTransfer[];
  }[];
}

/** Collector state needed to interpret an empty answer. */
export interface RhcFundingCoverage {
  collection_enabled: boolean;
  /** off | shadow | on */
  mode: string;
  heartbeat_at: string | null;
  collector_current: boolean;
  monitoring_started_at: string | null;
  /** Block cursor as a string (never a float). */
  last_committed_position: string | null;
  last_committed_at: string | null;
  tracked_intervals: { source: string; tracked_since: string; tracked_until: string | null }[];
  known_gaps: Record<string, unknown>[];
  supported_transfer_types: string[];
  unsupported_transfer_types: string[];
  recovery: unknown;
  history: string;
  [key: string]: unknown;
}

/**
 * Cross-wallet counts for a funding source. **ULTRA+ only** — stripped from
 * PRO responses, so always treat it as optional.
 */
export interface RhcFundingRelationships {
  same_source_wallet_count: number;
  same_source_deployer_count: number;
  /** true when a count hit the server cap and is a floor, not a total. */
  counts_capped: boolean;
  note: string;
}

/** One direct funding fact ("this address sent the wallet money"). */
export interface RhcFundingFact {
  source_address: string;
  asset: { funding_type: "native" | "token"; asset: string; symbol: string | null; decimals: number | null };
  /** Exact integer string — never a float. */
  amount_raw: string;
  amount: string | null;
  funded_at: string;
  last_funded_at: string;
  transfer_count: number;
  /** Exchange/bridge/router: common funding, never a connection signal. */
  shared_infrastructure?: boolean;
  /** ULTRA+ only; absent for PRO. */
  relationships?: RhcFundingRelationships;
  [key: string]: unknown;
}

/** An empty native/token funding slot: why nothing is shown. */
export interface RhcFundingEmptySlot {
  observed: false;
  /** not_supported | not_collected | none_observed */
  reason: string;
  explanation: string;
}

/**
 * "Where was this wallet funded from?" — additive block; absent when it could
 * not be computed (the shared-funder answer still stands). Coverage-dependent
 * keys are only present when the server may claim them, so most fields are
 * optional.
 */
export interface RhcDirectFunding {
  observed: boolean;
  /** Coverage level, e.g. `forward_only`. */
  coverage: string;
  coverage_explanation: string;
  observation_started_at: string | null;
  note?: string;
  native_funding?: RhcFundingFact | RhcFundingEmptySlot | null;
  token_funding?: RhcFundingFact | RhcFundingEmptySlot | null;
  sources?: RhcFundingFact[];
  source_count?: number;
  funder_explorer_url?: string | null;
  [key: string]: unknown;
}

export interface RhcWalletFundingResponse {
  chain: Chain;
  /** CAIP-2 id, e.g. `eip155:4663`. */
  chain_id: string;
  /** `ETH`. */
  native_asset: string;
  address: string;
  status: RhcFundingStatus;
  summary: string;
  shared_funders: RhcSharedFunder[];
  pagination: { limit: number; offset: number; total: number; has_more: boolean };
  coverage: RhcFundingCoverage;
  disclaimer: string;
  direct_funding?: RhcDirectFunding;
  /** 2026-10: what the funding collector can see for THIS address. */
  wallet_coverage?: RhcWalletFundingCoverage;
  _rid?: string;
}

/**
 * Per-address funding collector coverage (`wallet_coverage`). `not_tracked` = no
 * evidence is collected for it at all; `internal_transfers_not_visible` = tracked,
 * but the address is a contract / EIP-7702 smart account whose native funding
 * typically arrives as internal value the node cannot show.
 */
export interface RhcWalletFundingCoverage {
  state: "tracked" | "not_tracked" | "internal_transfers_not_visible";
  currently_tracked: boolean;
  ever_tracked: boolean;
  /** Resolved only while the address is currently tracked. */
  address_kind: "eoa" | "eoa_7702" | "contract" | "unknown" | null;
  limitations: Array<"spl_token_transfers_not_visible" | "internal_eth_transfers_not_visible" | "erc20_only_eth_weth_usdg_classified_as_funding">;
}

/** `history_coverage` block of `GET /rhc/tokens/{address}/holders`. */
export interface RhcHolderHistoryCoverage {
  state: "verified_interval" | "recovery_pending" | "partial_history";
  history: string;
  reason: string | null;
  fold_from_block: number | null;
  compared_at_block: number | null;
  verified_at_block: number | null;
}

// ─── Token locks & vesting (GET /rhc/tokens/locks, /rhc/tokens/{address}/locks, /rhc/tokens/unlocks) ───

export type RhcLockKind = "lock" | "vesting";

export type RhcUnlocksWithin = "1h" | "6h" | "24h" | "3d" | "7d" | "14d" | "30d" | "90d";

export interface RhcTokenLocksParams {
  /** 1–100. Default 50. */
  limit?: number;
  /** ISO instant — only locks created after it (poll cursor = pagination.next_since). */
  since?: string;
  /** ISO instant — only locks created before it (page back = pagination.next_before). LEGACY strict bound — prefer `cursor`. */
  before?: string;
  /** Opaque strict (created_at, id) cursor — `pagination.next_cursor`. Not combinable with `before`. */
  cursor?: string;
  token?: string;
  /** Depositor / creator wallet. */
  sender?: string;
  /** Beneficiary wallet. */
  recipient?: string;
  /** Locker contract address. */
  locker?: string;
  family?: RhcLockFamily;
  kind?: RhcLockKind;
  /** token (default) excludes LP locks; lp = only LP locks; all = both. */
  subject?: RhcLockSubject | "all";
  status?: RhcLockStatus;
  /** Post-filter on the deposited amount in USD. */
  min_usd?: number;
  /** Post-filter on the deposited amount as % of supply. */
  min_pct_of_supply?: number;
}

export type RhcLockFamily =
  | "pinklock" | "teamfinance" | "teamfinance-nft" | "uncx-v2-lp" | "uncx-v3-lp" | "uncx-vesting" | "vesting-fork"
  | "goplus" | "titan" | "titan-position" | "titan-vesting" | "hoodlock" | "hoodlock-vesting" | "sablier"
  | "stonkbrokers-vesting";

export type RhcLockSubject = "token" | "lp";

export type RhcLockStatus = "active" | "completed";

export interface RhcLockNextUnlock {
  at: string;
  kind: "cliff" | "final" | "tranche";
  amount_raw: string;
  amount: number | null;
  amount_usd: number | null;
}

/**
 * Who runs the lock contract, and how sure the server is (2026-10-02).
 * Identity is decided by the locker CONTRACT ADDRESS, never by the family:
 * a family is only an event shape (ABI) and forks copy shapes byte-for-byte.
 * `verified` = a known provider deployment (HoodLock vault + vesting, Sablier
 * Lockup v4, Titan Locker V2.1); `compatible` = the events match a known
 * provider's ABI (`compatible_with`) but the operator is NOT identified, so
 * `id` / `website_url` / `lock_url` are null; `unverified` = unknown shape.
 * `lock_url` is set only where the per-lock page format is proven (the HoodLock
 * vault's `/proof/lock/{locker_lock_id}`) — never guessed.
 */
export interface RhcLockProvider {
  id: string | null;
  name: string | null;
  identity: "verified" | "compatible" | "unverified";
  compatible_with: string | null;
  website_url: string | null;
  lock_url: string | null;
}

/** Independent on-chain evidence on Robinhood Chain Blockscout (2026-10-02). */
export interface RhcLockExplorer {
  locker_url: string | null;
  creation_tx_url: string | null;
}

/**
 * One lock / vesting contract. Amounts are raw base units as decimal STRINGS;
 * ui / usd / pct are null when decimals or price are unknown. `withdrawn_*`
 * is ALWAYS null — withdrawals are not tracked on RHC (create-only tape).
 */
export interface RhcTokenLock {
  /** `<tx_hash>:<log_index>` — the row identity. */
  lock_id: string;
  locker: string;
  locker_name: string | null;
  /** 2026-10-02 — who runs the locker; compatible ≠ verified (see {@link RhcLockProvider}). */
  provider: RhcLockProvider;
  /** 2026-10-02 — Blockscout links for the locker contract and the creation tx. */
  explorer: RhcLockExplorer;
  family: RhcLockFamily;
  family_name: string;
  locker_lock_id: string | null;
  kind: RhcLockKind;
  subject: RhcLockSubject;
  status: RhcLockStatus;
  token_address: string;
  /** Only on subject=lp. */
  lp: { kind: "v2_pair" | "v3_position" | "v4_position" | null; pool: string | null; token0: string | null; token1: string | null; token_id: string | null } | null;
  /** Depositor / creator — the dev-lock comparison key. */
  sender: string;
  recipient: string | null;
  tx_sender: string | null;
  name: string | null;
  amount_raw: string | null;
  amount: number | null;
  amount_usd: number | null;
  /** 2026-10-02 — the token price behind every `*_usd` field; always null on subject=lp rows. */
  price_usd: number | null;
  /** % of CURRENT supply; null when unknown, above 100.5, or on subject=lp rows. */
  amount_pct_of_supply: number | null;
  /** `token` | `lp_token` (v2 pair) | `liquidity` (uncx-v3) | null (NFT position). LP units never get usd / price / %. */
  amount_unit: string | null;
  locked_raw: string | null;
  locked: number | null;
  locked_usd: number | null;
  locked_pct_of_supply: number | null;
  unlocked_raw: string | null;
  unlocked: number | null;
  withdrawn_raw: null;
  withdrawn: null;
  start_at: string | null;
  cliff_at: string | null;
  end_at: string | null;
  /** 2026-10-02 — seconds until fully unlocked (>= 0); 0 once completed; null without an end date (perpetual). */
  seconds_until_end: number | null;
  /** 2026-10-02 — seconds until `next_unlock.at` (>= 0); null without a next unlock. */
  seconds_until_next_unlock: number | null;
  cliff_amount_raw: string | null;
  cliff_amount: number | null;
  continuous: boolean;
  perpetual: boolean;
  schedule?: Array<{ release_at: string; amount_raw: string; amount: number | null }>;
  next_unlock: RhcLockNextUnlock | null;
  cancelable: boolean | null;
  cancelable_by_sender: boolean | null;
  transferable: boolean | null;
  created_at: string;
  created_at_estimated: false;
  block_number: number;
  block_time: string;
  tx_hash: string;
  log_index: number;
  layout_verified: boolean;
  token?: { symbol: string | null; name: string | null; decimals: number | null; price_usd: number | null; market_cap_usd: number | null; liquidity_usd: number | null };
}

export interface RhcLockCoverage {
  families: readonly string[];
  withdrawals_tracked: false;
  cancels_tracked: false;
  lp_locks: string;
  note: string;
}

export interface RhcTokenLocksResponse {
  chain: Chain;
  locks: RhcTokenLock[];
  pagination: { limit: number; count: number; has_more: boolean; next_cursor?: string | null; next_since: string | null; next_before: string | null; scan?: { post_filtered: boolean; scanned: number; scan_truncated: boolean; scan_budget: number } };
  stream: { channel: string; note?: string; [k: string]: unknown };
  coverage: RhcLockCoverage;
  meta: { families: readonly string[]; note: string };
  _rid?: string;
}

export interface RhcTokenLockSummaryParams {
  status?: RhcLockStatus;
  family?: RhcLockFamily;
  /** Default all. */
  subject?: RhcLockSubject | "all";
  /** 1–500. Default 200 (the summary always covers every row). */
  limit?: number;
}

export interface RhcTokenLockSummaryResponse {
  chain: Chain;
  token_address: string;
  token: { symbol: string | null; name: string | null; decimals: number | null; price_usd: number | null; supply: number | null; market_cap_usd: number | null; liquidity_usd: number | null; facts_resolved: boolean };
  summary: {
    lock_count: number; complete: boolean; rows_considered: number;
    token_lock_count: number; lp_lock_count: number; lp_lock_active_count: number; active_count: number;
    by_family: Record<string, number>; by_kind: Record<string, number>;
    distinct_lockers: number; distinct_locker_contracts: number;
    locked_raw: string; locked: number | null; locked_usd: number | null; locked_pct_of_supply: number | null;
    deposited_raw: string; deposited: number | null; deposited_usd: number | null;
    unlocking_7d_raw: string; unlocking_7d: number | null; unlocking_7d_usd: number | null; unlocking_7d_pct_of_supply: number | null;
    unlocking_30d_raw: string; unlocking_30d: number | null; unlocking_30d_usd: number | null; unlocking_30d_pct_of_supply: number | null;
    next_unlock: (RhcLockNextUnlock & { lock_id?: string }) | null;
    active_cancelable_by_sender: number;
  };
  locks: RhcTokenLock[];
  coverage: RhcLockCoverage;
  meta: { families: readonly string[]; note: string; source: string };
  _rid?: string;
}

export interface RhcTokenUnlocksParams {
  /** Default 7d. */
  within?: RhcUnlocksWithin;
  token?: string;
  family?: RhcLockFamily;
  kind?: RhcLockKind;
  /** On the next-event amount. */
  min_usd?: number;
  /** On the next-event amount. */
  min_pct_of_supply?: number;
  /** Default soonest. */
  sort?: "soonest" | "largest_usd" | "largest_pct";
  /** 1–200. Default 50. */
  limit?: number;
}

export interface RhcTokenUnlock {
  unlock_at: string;
  in_seconds: number;
  event: "cliff" | "final" | "tranche";
  amount_raw: string;
  amount: number | null;
  amount_usd: number | null;
  amount_pct_of_supply: number | null;
  window_amount_raw: string;
  window_amount: number | null;
  window_amount_usd: number | null;
  window_amount_pct_of_supply: number | null;
  token_address: string;
  token: { symbol: string | null; name: string | null; decimals: number | null; price_usd: number | null; market_cap_usd: number | null };
  lock: {
    lock_id: string; locker: string; locker_name: string | null; family: RhcLockFamily; kind: RhcLockKind; name: string | null;
    sender: string; recipient: string | null;
    amount_raw: string; amount: number | null; amount_usd: number | null;
    locked_raw: string; locked: number | null; locked_usd: number | null;
    cliff_at: string | null; end_at: string | null; cancelable_by_sender: boolean | null; tx_hash: string;
  };
}

export interface RhcTokenUnlocksResponse {
  chain: Chain;
  window: { within: RhcUnlocksWithin; from: string; to: string };
  unlocks: RhcTokenUnlock[];
  pagination: { limit: number; count: number; total_in_window: number; has_more: boolean; candidates_capped: boolean };
  coverage: RhcLockCoverage;
  meta: { families: readonly string[]; note: string; source: string };
  _rid?: string;
}


/** One ranked early buyer on `GET /rhc/tokens/{address}/early-buyers`. */
export interface RhcEarlyBuyer {
  rank: number;
  wallet: string;
  first_buy_at: string | null;
  first_buy_block: number | null;
  /** null when there is no holding data for the wallet. */
  still_holding: boolean | null;
  /** Raw token balance (decimal string) from the Transfer-log fold. */
  balance: string | null;
  /** Source-verified fold observation; not necessarily current chain-head proof. */
  holding_status?: "verified_nonzero" | "verified_zero" | "unverified";
  holding_reason?:
    | "holder_read_failed"
    | "supply_reconciliation_unverified"
    | "invalid_holder_balance"
    | "indexed_nonzero_balance"
    | "indexed_zero_balance"
    | "pinned_chain_nonzero_balance"
    | "pinned_chain_zero_balance"
    | "pinned_chain_balance_missing";
  position: "open" | "closed" | "unknown";
  bought_eth: number | null;
  sold_eth: number | null;
  /** sold_eth − bought_eth; a profit only when position is "closed". */
  realized_eth: number | null;
  trades: number | null;
  avg_entry_mc_usd: number | null;
  /** Only with include_scout_scores=true. false = not a known KOL address; null = unknown (scout read failed). */
  is_kol?: boolean | null;
  /** Only with include_scout_scores=true: this KOL's scout score as of its own first_buy_at (no hindsight). */
  scout_score?: RhcScoutScore | null;
}

export interface RhcEarlyBuyersParams {
  /** Ranking depth (1–20). Default: 20. */
  limit?: number;
  /** ULTRA+: verify every ranked buyer's balanceOf at one pinned block; all verified or 503. */
  verify_current_balances?: boolean;
  /** PRO+: add `is_kol` + `scout_score` per buyer (score as of its own first buy). */
  include_scout_scores?: boolean;
}

/**
 * `GET /rhc/tokens/{address}/early-buyers` — first buyers of a token, ranked, with
 * still-holding status. An unranked token returns an empty list with
 * `summary: null` and a `note` (ranks come from a daily sweep).
 */
export interface RhcEarlyBuyersResponse {
  chain: Chain;
  token_address: string;
  early_buyers: RhcEarlyBuyer[];
  count: number;
  computed_at: string | null;
  /** still_holding is exact only when this is true. */
  holdings_verified: boolean | null;
  /** Block of the latest supply reconciliation of the holder fold (not an atomic chain-head snapshot). */
  holder_recon_block?: number | null;
  holder_recon_checked_at?: string | null;
  /** Present only after ALL verify_current_balances checks passed at one pinned block (ULTRA+). */
  onchain_balance_verification?: {
    source: "rhc_node_pinned_balanceOf";
    block_number: number;
    block_hash: string;
    checked_at: string;
    verified_wallets: number;
    complete: true;
  };
  /** Only with include_scout_scores=true. */
  scout_scores_status?: "ok" | "unavailable" | "timeout" | "error";
  /** Only with include_scout_scores=true: the scout score method. */
  scout_scores_note?: string;
  summary: {
    ranked: number;
    with_holding_data: number;
    still_holding: number;
    exited: number;
    /** Wallets missing a valid holder read / supply reconciliation / raw balance. */
    unknown_holding?: number;
    closed_positions: number;
    realized_eth_closed_only: number | null;
  } | null;
  source?: { method: string; note: string };
  /** Present on the unranked answer. */
  note?: string;
  _rid?: string;
}

// ─── Wallet intelligence ─────────────────────────────────────────────────────
//
// Every figure below is ETH-denominated. Cost basis is FIFO over a rolling
// 90-day window, so "open" means FIFO-unmatched buys INSIDE that window — a
// position opened before it reads as a sell with no matching buy. That is what
// `cost_basis_observable_from` and `partial` disclose.

export interface RhcWalletStats {
  first_seen: string | null;
  last_seen: string | null;
  total_trades: number;
  /** Denominator for every PnL figure. */
  analyzed_trades: number;
  /** Pre-2026-07-18 rows with a NULL `trader_eoa` — unattributable by design. */
  unattributed_trades: number;
  unsized_trades: number;
  buys: number;
  sells: number;
  bought_eth: number;
  sold_eth: number;
  realized_pnl_eth: number;
  unrealized_pnl_eth: number;
  total_pnl_eth: number;
  /** FIFO-unmatched DEX buys x current price. NOT an on-chain balance: see `holdings.verified_value_eth` on the profile. */
  held_value_eth: number;
  unique_tokens: number;
  /** FIFO-open positions (unmatched DEX buys). How many are actually still held is in the profile's `holdings`. */
  open_positions: number;
  window_days: number;
  /** Hit the per-wallet trade cap — figures cover part of the window only. */
  partial: boolean;
}

export interface RhcWalletFlags {
  is_kol: boolean;
  kol_name: string | null;
  is_deployer: boolean;
  deployer_tier: string | null;
  deployer_tokens: number | null;
  deployer_runner_rate: number | null;
  is_alpha_tracked: boolean;
  alpha_win_rate: number | null;
  alpha_net_eth: number | null;
  alpha_tokens_traded: number | null;
  likely_bot: boolean | null;
  is_dumper: boolean;
  dump_cluster: Record<string, unknown>;
  early_buyer_tokens: number;
}

export interface RhcWalletProfileResponse {
  chain: Chain;
  address: string;
  stats: RhcWalletStats;
  flags: RhcWalletFlags;
  top_tokens: Record<string, unknown>[];
  recent_trades: Record<string, unknown>[];
  derived: {
    win_rate: number | null;
    wins: number;
    losses: number;
    avg_trade_size_eth: number | null;
    is_active: boolean;
  };
  /**
   * Server 2026-10-02 — on-chain verification of every FIFO-open position.
   * `top_tokens[].holding_status` carries the per-token status
   * ({@link RhcHoldingStatus}; null when the token is FIFO-closed), and
   * `top_tokens[].still_holding` keeps its FIFO meaning. null when the
   * snapshot was unavailable; absent on older servers.
   */
  holdings?: RhcHoldingsSummary | null;
  /** Snapshot timed out — `flags` still resolve. */
  stats_unavailable: boolean;
  /** The wallet trio shares one snapshot cache; `true` = this call reused it. */
  cache_hit: boolean;
  _rid?: string;
}

/**
 * Server 2026-10-02 — on-chain status of a FIFO-open position, from
 * `balanceOf` on our own Robinhood Chain node. `HELD` = balance within 0.5 % of
 * the FIFO amount; `PARTIALLY_REDUCED` = 0 < balance < FIFO;
 * `TRANSFERRED_OR_DISPOSED` = balance 0; `EXTERNAL_INFLOW` = balance > FIFO (the
 * excess has no cost basis, never trading profit); `BALANCE_UNVERIFIED` = the
 * read failed, the token is non-standard or decimals disagree (no value, never
 * assumed held).
 */
export type RhcHoldingStatus =
  | "HELD"
  | "PARTIALLY_REDUCED"
  | "TRANSFERRED_OR_DISPOSED"
  | "EXTERNAL_INFLOW"
  | "BALANCE_UNVERIFIED";

export type RhcHoldingUnverifiedReason =
  | "rpc_unavailable"
  | "call_failed"
  | "decimals_failed"
  | "over_cap"
  | "decimals_mismatch"
  | "decimals_unknown";

/** Proven-holdings view over every FIFO-open position (`holdings` / `summary.holdings`). */
export interface RhcHoldingsSummary {
  balance_source: "rhc_node_multicall3";
  checked_at: string;
  /** `false` when at least one position is BALANCE_UNVERIFIED (it contributes no value). */
  complete: boolean;
  fifo_open_positions: number;
  held: number;
  partially_reduced: number;
  transferred_or_disposed: number;
  external_inflow: number;
  unverified: number;
  /** Proven balances x current price. Unverified and unpriced positions contribute nothing. */
  verified_value_eth: number;
  /** Verified positions with a non-zero balance but no current price. */
  unpriced_held: number;
  /** Cost basis of the FIFO-known portion still in the wallet. */
  cost_basis_held_eth: number;
  /** Unrealized PnL on the known-cost, still-held portion only. */
  unrealized_known_eth: number;
  /** Cost basis of FIFO lots no longer in the wallet. Outcome unknown: neither realized nor unrealized. */
  cost_basis_not_held_eth: number;
}

export interface RhcOpenPosition {
  token_address: string;
  token_symbol: string | null;
  token_name: string | null;
  launchpad: string | null;
  is_graduated: boolean | null;
  token_amount: number;
  cost_basis_eth: number;
  avg_entry_price_eth: number;
  current_price_eth: number | null;
  current_value_eth: number | null;
  unrealized_eth: number | null;
  unrealized_pct: number | null;
  current_mc_usd: number | null;
  liquidity_usd: number | null;
  /** `v4_virtual_ceiling` = bonding-curve ceiling, NOT withdrawable TVL. */
  liquidity_basis: "v4_virtual_ceiling" | "measured";
  buys_in_position: number;
  realized_so_far_eth: number;
  first_buy_at: string | null;
  last_buy_at: string | null;
}

/**
 * A `/positions` row: the FIFO position (unchanged meaning) plus its on-chain
 * check. The balance fields are absent on servers older than 2026-10-02.
 */
export interface RhcVerifiedOpenPosition extends RhcOpenPosition {
  /** Same as `token_amount`: DEX buys not matched by a DEX sell. A trading position, not a balance. */
  fifo_unmatched_amount?: number | null;
  /** balanceOf(wallet) / 10^decimals from our node. null = not proven. */
  current_onchain_balance?: number | null;
  holding_status?: RhcHoldingStatus;
  holding_unverified_reason?: RhcHoldingUnverifiedReason | null;
  /** min(balance, FIFO): the held part whose cost basis is known. */
  held_known_amount?: number | null;
  external_inflow_amount?: number | null;
  /** current_onchain_balance x current price. 0 when transferred out; null when unverified or unpriced. */
  current_holding_value_eth?: number | null;
  cost_basis_held_eth?: number | null;
  /** Unrealized on the known-cost, still-held portion only. */
  unrealized_known_eth?: number | null;
  /** Cost basis of the FIFO portion no longer in the wallet. Outcome unknown. */
  cost_basis_not_held_eth?: number | null;
}

export interface RhcClosedPosition {
  token_address: string;
  token_symbol: string | null;
  buy_count: number;
  sell_count: number;
  bought_eth: number;
  sold_eth: number;
  pnl_eth: number;
  roi_pct: number | null;
  hold_minutes: number | null;
  result: "win" | "loss" | "breakeven";
  first_trade: string | null;
  last_trade: string | null;
}

/** Why a wallet PnL answer is incomplete (empty when complete). */
export type RhcPnlIncompleteReason =
  | "proceeds_unattributed"
  | "unknown_consideration"
  | "missing_cost_basis"
  | "time_budget"
  | "scope_recent";

export interface RhcWalletPnlParams {
  /** `recent` (2026-11-22): compute from only the most recent trades (see `trade_cap`). Default: full window. */
  scope?: "full" | "recent";
}

export interface RhcWalletPnlResponse {
  chain: Chain;
  address: string;
  window_days: number;
  completeness?: "complete" | "incomplete";
  incomplete_reasons?: RhcPnlIncompleteReason[];
  /** `?scope=recent` only. */
  scope?: "recent_trades";
  /** `?scope=recent` only: trades this PnL was computed from (at most `trade_cap`). */
  trades_used?: number;
  /** `?scope=recent` only. */
  trade_cap?: number;
  /** `?scope=recent` only: span of the trades read. */
  from?: string | null;
  to?: string | null;
  /** `?scope=recent` only: true when no older trade exists in the window. */
  covers_full_window?: boolean;
  /** `?scope=recent` only: why older trades were not read. */
  truncated_by?: "trade_cap" | "time_budget" | null;
  /** Data contract (`rhc-wallet-pnl.v1`). Absent on older servers. */
  data_contract?: RhcDataContract;
  summary: {
    realized_eth: number;
    unrealized_eth: number;
    total_pnl_eth: number;
    total_bought_eth: number;
    total_sold_eth: number;
    wins: number;
    losses: number;
    win_rate: number | null;
    profit_factor: number | null;
    avg_hold_minutes: number | null;
    median_hold_minutes: number | null;
    max_drawdown_eth: number;
    open_positions_count: number;
    closed_positions_count: number;
    total_tokens_traded: number;
    best_realized: Record<string, unknown> | null;
    worst_realized: Record<string, unknown> | null;
  };
  pnl_curve: { date: string; day_pnl: number; cumulative_pnl: number; trades: number }[];
  closed_positions: RhcClosedPosition[];
  open_positions: RhcOpenPosition[];
  notes: {
    denomination: "ETH";
    /** Buys before this date are invisible to cost basis. */
    cost_basis_observable_from: string;
    data_through: string | null;
    trades_seen: number;
    trades_analyzed: number;
    trades_unattributed: number;
    trades_unsized: number;
    partial: boolean;
    partial_reason: string;
  };
  cache_hit: boolean;
  _rid?: string;
}

export interface RhcWalletPositionsResponse {
  chain: Chain;
  address: string;
  window_days: number;
  summary: {
    open_positions: number;
    total_cost_basis_eth: number;
    total_current_value_eth: number;
    total_unrealized_eth: number;
    /** Excluded from the value and unrealized totals. */
    unpriced_positions: number;
    /** Server 2026-10-02 — on-chain verification of the positions; absent on older servers. */
    holdings?: RhcHoldingsSummary;
  };
  /** FIFO positions plus (server 2026-10-02) their on-chain balance check. */
  positions: RhcVerifiedOpenPosition[];
  notes: Record<string, unknown>;
  _rid?: string;
}

export interface RhcWalletTradesParams {
  /** 1–200, default 50. */
  limit?: number;
  /** Opaque keyset cursor — the previous response's `next_before`. */
  before?: string;
  /** ISO-8601 with offset. */
  since?: string;
  action?: "buy" | "sell";
  /** Restrict to one token address (0x, 40 hex). */
  token?: string;
}

export interface RhcWalletTrade {
  token_address: string | null;
  token_symbol: string | null;
  token_name: string | null;
  launchpad: string | null;
  action: "buy" | "sell" | null;
  eth_amount: number | null;
  token_amount: number | null;
  price_native: number | null;
  price_usd: number | null;
  mc_usd_at_trade: number | null;
  dex: string | null;
  pool: string | null;
  router: string | null;
  method_selector: string | null;
  tx_hash: string;
  log_index: number;
  block_number: number;
  block_time: string;
}

export interface RhcWalletTradesResponse {
  chain: Chain;
  address: string;
  trades: RhcWalletTrade[];
  count: number;
  has_more: boolean;
  next_before: string | null;
  _rid?: string;
}

// ─── Wallet tracker (watchlist) ──────────────────────────────────────────────
//
// Quotas are PER CHAIN: PRO 50 / ULTRA 100 / BUSINESS 500 RHC wallets,
// independent of the Solana watchlist. Addresses are lowercased on write to
// match `rhc_trades.trader_eoa`.

export interface RhcTrackedWallet {
  wallet_address: string;
  label: string | null;
  added_at: string;
}

export interface RhcWalletTrackerListResponse {
  chain: Chain;
  wallets: RhcTrackedWallet[];
  count: number;
  /** Per-tier cap for this chain. */
  limit: number;
  remaining: number;
  _rid?: string;
}

export interface RhcWalletTrackerAddParams {
  wallet_address: string;
  /** 1–64 chars. Omit to leave unlabelled — `null` is rejected on add. */
  label?: string;
}

export interface RhcWalletTrackerWalletResponse {
  chain: Chain;
  wallet: RhcTrackedWallet;
  _rid?: string;
}

export interface RhcWalletTrackerRemovedResponse {
  chain: Chain;
  /** The lowercased address that was removed. */
  removed: string;
  _rid?: string;
}

export interface RhcWalletTrackerTradesParams {
  limit?: number;
  before?: string;
  /** Must already be on the watchlist. */
  wallet?: string;
  action?: "buy" | "sell";
  token?: string;
}

export interface RhcWalletTrackerTradesResponse {
  chain: Chain;
  trades: (RhcWalletTrade & { trader_eoa: string | null; label: string | null })[];
  count: number;
  has_more: boolean;
  next_before: string | null;
  _rid?: string;
}

export interface RhcWalletTrackerSummaryParams {
  /** Lookback window, default `7d`. */
  period?: string;
  wallet?: string;
}

export interface RhcWalletTrackerSummaryResponse {
  chain: Chain;
  period: string;
  interval: string;
  /** Rollup timed out — per-wallet stats are zeroed, not absent. */
  stats_unavailable: boolean;
  wallets: (RhcTrackedWallet & {
    stats: {
      trades: number;
      buys: number;
      sells: number;
      buy_eth: number;
      sell_eth: number;
      net_eth: number;
      tokens_traded: number;
      last_trade_at: string | null;
    };
  })[];
  _rid?: string;
}

// ─── Rule engines: shared ────────────────────────────────────────────────────

/**
 * Where a fired rule is delivered. `websocket` needs no `webhook_url`; anything
 * else requires one. A `webhook_secret` is minted (once, on create) only when a
 * webhook URL is set — payloads are signed HMAC-SHA256 over `<timestamp>.<body>`
 * in the `X-MadeOnSol-Signature` header.
 */
export type DeliveryMode = "webhook" | "websocket" | "both";

/** Every rule-engine DELETE returns this. */
export interface RhcDeletedResponse {
  chain: Chain;
  deleted: boolean;
  _rid?: string;
}

// ─── Copy-trade rules (/rhc/copytrade/subscriptions) ─────────────────────────

/** Which side of the tape a copy-trade rule reacts to. */
export type RhcCopyTradeOnlyAction = "buy" | "sell" | "both";

/** How the suggested size is derived from the source trade. */
export type RhcCopyTradeSizingMode = "fixed" | "proportional" | "percent_source";

export interface RhcCopyTradeSubscription {
  /** Numeric identity PK. */
  id: number;
  name: string | null;
  /** Lowercase 0x wallets this rule follows (the API lowercases on write). */
  source_wallets: string[];
  /** Minimum source-trade size in ETH for the rule to fire. */
  min_trade_eth: number;
  only_action: RhcCopyTradeOnlyAction;
  sizing_mode: RhcCopyTradeSizingMode;
  /** ETH when `sizing_mode` is `fixed`, else a multiplier of the source trade. */
  sizing_amount: number;
  delivery_mode: DeliveryMode;
  webhook_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  /**
   * Source wallets that are tracked RHC KOL wallets (`kol_evm_wallets`). Under
   * `source_admission: "any_wallet"` (production since 2026-10-04) this is KOL
   * enrichment only; under the legacy `"kol_only"` engine only these fire.
   * null when the tracking read failed. Server 2026-09-25 on.
   * @deprecated 2026-10-04 — kept and still filled; KOL membership is enrichment only.
   */
  source_wallets_tracked?: string[] | null;
  /**
   * Source wallets that are not tracked KOL wallets. Under `"any_wallet"` they
   * fire like any other wallet; under the legacy `"kol_only"` engine they never
   * produce a signal.
   * @deprecated 2026-10-04 — kept and still filled; KOL membership is enrichment only.
   */
  source_wallets_untracked?: string[] | null;
  /** Present only when something needs attention (legacy kol_only: `untracked_source_wallets`); omitted under any_wallet. */
  warnings?: RhcCopyTradeRuleWarning[];
  /**
   * Whether the rule can fire right now, separate from `is_active` (your
   * switch); see {@link RhcCopyTradeOperationalState}. Server 2026-10-02 on;
   * absent on older servers.
   */
  operational_state?: RhcCopyTradeOperationalState;
  /** Server 2026-10-04 — which trades the RUNNING engine admits. Absent = unknown (legacy kol_only semantics). */
  source_admission?: RhcCopyTradeSourceAdmission;
  /** Server 2026-10-04 — present only with `operational_state: "monitoring_unavailable"`: e.g. `dex_stream_stale`, `trade_stream_stale`, `source_producer_stale`, `bus_disconnected`, `engine_state_stale`. */
  monitoring_reasons?: string[];
  /** Server 2026-12-06 — live delivery of this rule's signals over the last 7 days. `null` = the summary could not be read (unknown), not zero. */
  delivery_7d?: RhcCopyTradeDelivery7d | null;
}

/**
 * Live delivery of a copy-trade rule's signals over the last 7 days (server 2026-12-06).
 * A signal is created when the source wallet trades and then pushed (WebSocket and/or
 * webhook); `not_delivered_*` count signals created but not pushed live, by reason.
 * A rule with no signals in the window has `signals: 0`.
 */
export interface RhcCopyTradeDelivery7d {
  window_days?: number;
  /** Signals created in the window. */
  signals?: number;
  /** Signals written to a live socket or accepted by the webhook. */
  delivered?: number;
  /** Created while no WebSocket connection was open. */
  not_delivered_ws_not_connected?: number;
  /** Created while a connection was open but not subscribed to the copy-trade channel. */
  not_delivered_ws_not_subscribed?: number;
  /** Not delivered for another reason (webhook failure, replay dropped, ...). */
  not_delivered_other?: number;
  last_signal_at?: string | null;
  last_delivered_at?: string | null;
}

/**
 * Which trades the running copy-trade engine admits. `any_wallet` (production
 * since 2026-10-04): copy-trade rules can now follow any valid 0x wallet, KOL or
 * not (the ERC-4337 userOp sender on bundled transactions; KOL membership is
 * enrichment only). `kol_only`: legacy, only tracked KOL wallets fire.
 */
export type RhcCopyTradeSourceAdmission = "kol_only" | "any_wallet";

/**
 * Whether a copy-trade rule can fire. Under `any_wallet`: `eligible`, or an
 * infrastructure state — `monitoring_pending` (rule changed after the engine's
 * last load, live within seconds), `monitoring_unavailable` (engine / trade
 * stream not reporting; it fires nothing then, see `monitoring_reasons`),
 * `source_capacity_unavailable` (engine source-wallet cap reached). Legacy
 * `kol_only`: `no_tracked_sources` (none of the wallets is a tracked KOL
 * wallet) | `unknown` (the tracking read failed; never assumed eligible).
 */
export type RhcCopyTradeOperationalState =
  | "eligible" | "monitoring_pending" | "monitoring_unavailable" | "source_capacity_unavailable"
  | "no_tracked_sources" | "unknown";

export interface RhcCopyTradeRuleWarning {
  code: "untracked_source_wallets" | "source_wallet_tracking_unavailable" | (string & {});
  message: string;
}

export interface RhcCopyTradeListResponse {
  chain: Chain;
  subscriptions: RhcCopyTradeSubscription[];
  _rid?: string;
}

export interface RhcCopyTradeCreateParams {
  name?: string;
  /** 1–250 EVM addresses (0x, 40 hex); the per-tier cap is enforced server-side. */
  source_wallets: string[];
  /** Default 0. */
  min_trade_eth?: number;
  /** Default `buy`. */
  only_action?: RhcCopyTradeOnlyAction;
  /** Default `fixed`. */
  sizing_mode?: RhcCopyTradeSizingMode;
  sizing_amount: number;
  /** Default `webhook`. */
  delivery_mode?: DeliveryMode;
  /** HTTPS only. Required unless `delivery_mode` is `websocket`. */
  webhook_url?: string;
}

export interface RhcCopyTradeCreateResponse {
  chain: Chain;
  subscription: RhcCopyTradeSubscription;
  /** Shown ONCE — null when `delivery_mode` is `websocket`. */
  webhook_secret: string | null;
  note: string;
  /** Mirror of `subscription.warnings` — present when any source wallet is untracked or the tracking lookup was unavailable. */
  warnings?: RhcCopyTradeRuleWarning[];
  _rid?: string;
}

export interface RhcCopyTradeGetResponse {
  chain: Chain;
  subscription: RhcCopyTradeSubscription;
  _rid?: string;
}

export interface RhcCopyTradeUpdateParams {
  /** `null` clears the label. */
  name?: string | null;
  source_wallets?: string[];
  min_trade_eth?: number;
  only_action?: RhcCopyTradeOnlyAction;
  sizing_mode?: RhcCopyTradeSizingMode;
  sizing_amount?: number;
  delivery_mode?: DeliveryMode;
  webhook_url?: string | null;
  is_active?: boolean;
}

// ─── Copy-trade fire history (/rhc/copytrade/signals) ────────────────────────

export interface RhcCopyTradeSignalsParams {
  /** Scope to one of your rules — 404 if you do not own it. */
  subscription_id?: number;
  /** ISO 8601 lower bound on `fired_at`. */
  since?: string;
  /** 1–500. Default: 50. */
  limit?: number;
}

export interface RhcCopyTradeSignal {
  id: number;
  subscription_id: number;
  fired_at: string;
  /** The followed wallet whose trade triggered the fire. */
  source_wallet: string;
  action: TradeAction;
  token_address: string;
  token_symbol: string | null;
  token_name: string | null;
  /** Size of the source trade, ETH. */
  source_eth_amount: number | null;
  /** Size your rule's `sizing_mode` implies, ETH. */
  suggested_eth_amount: number | null;
  price_usd: number | null;
  dex: string | null;
  tx_hash: string;
  delivered: boolean;
  delivered_at: string | null;
}

export interface RhcCopyTradeSignalsResponse {
  chain: Chain;
  signals: RhcCopyTradeSignal[];
  count: number;
  _rid?: string;
}

// ─── Price alerts (/rhc/price-alerts) ────────────────────────────────────────

/** Lifecycle of an alert. Terminal states are `recovered` and `expired`. */
export type RhcPriceAlertStatus = "watching" | "dipped" | "recovered" | "expired";

export interface RhcPriceAlert {
  id: number;
  name: string | null;
  token_address: string;
  token_symbol: string | null;
  /** MC captured at creation — an alert is a delta from the moment you set it. */
  baseline_mc_usd: number;
  drop_pct: number;
  /** Null for a dip-only, terminal alert. */
  recovery_pct: number | null;
  status: RhcPriceAlertStatus;
  /** Lowest MC seen since the dip fired. */
  dip_low_mc_usd: number | null;
  dip_fired_at: string | null;
  delivery_mode: DeliveryMode;
  webhook_url: string | null;
  is_active: boolean;
  /** Alerts self-expire 30 days after creation. */
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface RhcPriceAlertListResponse {
  chain: Chain;
  alerts: RhcPriceAlert[];
  _rid?: string;
}

export interface RhcPriceAlertCreateParams {
  name?: string;
  /** Must already be tracked on RHC with a market cap, else 400. */
  token_address: string;
  /** 0.01–99.99. */
  drop_pct: number;
  /** 0.01–1000. Omit for a dip-only, terminal alert. */
  recovery_pct?: number;
  /** Default `webhook`. */
  delivery_mode?: DeliveryMode;
  webhook_url?: string;
}

/**
 * How RHC alerts are evaluated. Since 2026-09-15 they are **event-driven** off
 * the `rhc:dex_trade` feed (each trade re-evaluates the alerts on its token),
 * with a price-table poll (`fallback_poll_seconds`: fast while the feed is
 * degraded or a trade carried no market cap, slow otherwise) and a trade-tape
 * replay after a feed outage as safety nets. Latency is a few seconds (the
 * chain trade flush is ~2 s) — **not** parity with the sub-second Solana
 * alerts. Older servers answered `mode: "polled"` (a ~15 s poll).
 */
export interface RhcPriceAlertEvaluation {
  mode: "event_driven" | "polled";
  /** The feed that triggers evaluation (`"rhc:dex_trade"`); absent when `polled`. */
  trigger?: string;
  /** Kept for compatibility: now the fast fallback poll (was the 15 s poll interval). */
  interval_seconds: number;
  /** Safety-net price-table poll intervals in seconds. */
  fallback_poll_seconds?: { fast: number; slow: number };
  note: string;
}

export interface RhcPriceAlertCreateResponse {
  chain: Chain;
  alert: RhcPriceAlert;
  /** Shown ONCE — null when `delivery_mode` is `websocket`. */
  webhook_secret: string | null;
  evaluation: RhcPriceAlertEvaluation;
  note: string;
  _rid?: string;
}

export interface RhcPriceAlertGetResponse {
  chain: Chain;
  alert: RhcPriceAlert;
  _rid?: string;
}

/**
 * `token_address`, `drop_pct` and `recovery_pct` are immutable — retuning a
 * threshold mid-flight would make the alert's recorded events uninterpretable.
 * Delete and recreate instead.
 */
export interface RhcPriceAlertUpdateParams {
  name?: string | null;
  delivery_mode?: DeliveryMode;
  webhook_url?: string | null;
  is_active?: boolean;
}

// ─── Price-alert events (/rhc/price-alerts/events) ───────────────────────────

export type RhcPriceAlertEventType = "dip" | "recovery";

export interface RhcPriceAlertEventsParams {
  /** Scope to one of your alerts — 404 if you do not own it. */
  alert_id?: number;
  event_type?: RhcPriceAlertEventType;
  /** ISO 8601 lower bound on `fired_at`. */
  since?: string;
  /** 1–500. Default: 50. */
  limit?: number;
}

export interface RhcPriceAlertEvent {
  id: number;
  alert_id: number;
  event_type: RhcPriceAlertEventType;
  fired_at: string;
  token_address: string;
  baseline_mc_usd: number;
  current_mc_usd: number;
  /** Measured drop at fire time, percent. */
  drop_pct_actual: number | null;
  dip_low_mc_usd: number | null;
  /** Measured bounce off the dip low, percent — recovery events only. */
  recovery_pct_actual: number | null;
  delivered: boolean;
  delivered_at: string | null;
}

/* ── WebSocket payloads: rhc:dex_trade(_unattributed) enrichment + rhc:token_price (WS Phase 2, 2026-09-22) ── */

/** One side of a swap as the server resolved it. `decimals` null = not yet enriched. */
export interface RhcSideIdentity {
  address: string | null;
  symbol: string | null;
  decimals: number | null;
}

/** known: decimals AND symbol resolved · pending: token seen, enrichment queued · unknown: never seen. */
export type RhcMetadataStatus = "known" | "pending" | "unknown";
/** fresh: swap-derived quote inside the producer's 60-min freshness rule · stale: priced through the v4 pool-state fallback · none: unpriced. */
export type RhcPriceStatus = "fresh" | "stale" | "none";
export type RhcPriceSource = "swap_quote" | "pool_state_quote";
/** Why `mc_usd` is null (or "ok"). `liquidity_gate` = MC exceeded pool TVL x 50,000, the same gate that nulls the stored MC. */
export type RhcMcStatus = "ok" | "no_price" | "no_supply" | "dust" | "ceiling" | "liquidity_gate" | "no_liquidity";
export type RhcSideReason = "both_sides_quote" | "no_recognized_quote";

/**
 * `rhc:dex_trade` frame `data` (channel `rhc:dex_trades`, ULTRA+). Every field
 * that existed before 2026-09-22 keeps its name; the block from
 * `amount_in_raw` down is the additive enrichment. `*_raw` amounts are uint256
 * as EXACT decimal strings — never parse them into a float. A KOL trade also
 * appears on `rhc:kol_trades` with the same `tx_hash` + `log_index` (different
 * event id). The durable backfill rebuilds every key it can and lists the rest
 * in the frame's `missing` (liquidity_usd, quote.usd, quote.observed_at).
 */
export interface RhcDexTradeEvent {
  chain: "robinhood";
  token_address: string;
  token_symbol: string | null;
  action: "buy" | "sell";
  dex: string;
  pool: string;
  eth_amount: number | null;
  price_usd: number | null;
  mc_usd: number | null;
  /** Pool TVL at broadcast (null = not yet tracked, never "zero"). */
  liquidity_usd: number | null;
  trader: string | null;
  tx_hash: string;
  log_index: number;
  block_number: number;
  traded_at: string;
  amount_in_raw: string | null;
  amount_out_raw: string | null;
  token_amount_raw: string | null;
  quote_amount_raw: string | null;
  token: RhcSideIdentity;
  quote: RhcSideIdentity & { usd: number | null; observed_at: string | null };
  token_decimals: number | null;
  quote_decimals: number | null;
  metadata_status: RhcMetadataStatus;
  price_status: RhcPriceStatus;
  price_source: RhcPriceSource | null;
  /** ISO block time of the print the price was observed at; null when unpriced. */
  price_observed_at: string | null;
  mc_status: RhcMcStatus | null;
  /** `action` when a canonical quote (WETH / ETH / USDG / VIRTUAL or an equity quote) defines "the token", else null. */
  side: "buy" | "sell" | null;
  side_reason: RhcSideReason | null;
  launchpad: string | null;
}

/** `rhc:dex_trade_unattributed` frame `data` (channel `rhc:dex_trades_unattributed`, ULTRA+). Raw legs plus per-leg identity; never a buy/sell side. */
export interface RhcDexTradeUnattributedEvent {
  chain: "robinhood";
  dex: string;
  pool: string;
  token_in: string;
  token_out: string;
  amount_in: string | number | null;
  amount_out: string | number | null;
  liquidity_usd: number | null;
  trader: string | null;
  tx_hash: string;
  log_index: number;
  block_number: number;
  traded_at: string;
  amount_in_raw: string | null;
  amount_out_raw: string | null;
  token_in_meta: RhcSideIdentity;
  token_out_meta: RhcSideIdentity;
  metadata_status: RhcMetadataStatus;
  price_status: "none";
  price_source: null;
  price_observed_at: null;
  side: null;
  side_reason: RhcSideReason;
}

/** Why a tick is not `fresh`. Every rule reuses a server-side pricing guard; none is client-tunable. */
export type RhcTickQualityReason =
  | "no_price"             // unpriced print / row
  | "dust_trade"           // < 0.0005 ETH — the canonical price row ignores it
  | "curve_live"           // AMM print within 5 min of a bonding-curve print for the same token
  | "state_quote_fallback" // priced through the v4 pool-state fallback
  | "low_liquidity"        // the liquidity-ratio gate nulled the MC
  | "price_age"            // older than the 15-min stale line
  | "mc_ceiling";          // MC at or above the $1B backstop

/**
 * `rhc:token_price` frame `data` (channel `rhc:token_prices`, PRO+, address-
 * scoped). On subscribe every address first gets ONE frame with
 * `snapshot: true` (the current price row; `source: "rhc_token_prices"`), then
 * ticks derived from the RHC trade feed (`source: "rhc-dex-stream:trade"`),
 * at most one per address per 250 ms with the latest value. A `stale` or
 * `unreliable` price is only ever delivered with its flag — treat `quality`
 * as part of the price. State stream: no `seq` / `id`, not replayed; a resume
 * sends a fresh snapshot.
 */
export interface RhcTokenPriceTick {
  chain: "robinhood";
  address: string;
  symbol: string | null;
  price_usd: number | null;
  /** ETH-denominated price; present on snapshots, null on trade-derived ticks. */
  price_native: number | null;
  market_cap_usd: number | null;
  liquidity_usd: number | null;
  source_pool: string | null;
  source_dex: string | null;
  /** ISO block time of the print (tick) or the last trade (snapshot). */
  observed_at: string | null;
  /** Age of `observed_at` when the frame was built (ms). */
  price_age_ms: number | null;
  quality: "fresh" | "stale" | "unreliable";
  quality_reason: RhcTickQualityReason | null;
  price_source: RhcPriceSource | null;
  /** The print this tick came from; null on a snapshot. */
  tx_hash: string | null;
  log_index: number | null;
  block_number: number | null;
  source: "rhc_token_prices" | "rhc-dex-stream:trade";
}

export interface RhcPriceAlertEventsResponse {
  chain: Chain;
  events: RhcPriceAlertEvent[];
  count: number;
  _rid?: string;
}

// ─── KOL coordination rules (/rhc/kol/coordination/alerts) ───────────────────

export interface RhcCoordinationAlertRule {
  /** UUID. */
  id: string;
  name: string | null;
  /** Distinct tracked KOL buyers needed to fire (2–50). */
  min_kols: number;
  /** Rolling window those buys must land inside (1–60 minutes). */
  window_minutes: number;
  min_score: number;
  /** Minutes before the same token can fire again (1–1440). */
  cooldown_min: number;
  /** Score jump that breaks the cooldown early (0–100). */
  score_jump_break: number;
  min_mc_usd: number | null;
  max_mc_usd: number | null;
  delivery_mode: DeliveryMode;
  webhook_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface RhcCoordinationAlertListResponse {
  chain: Chain;
  rules: RhcCoordinationAlertRule[];
  _rid?: string;
}

export interface RhcCoordinationAlertCreateParams {
  name?: string;
  /** 2–50. Default: 3. */
  min_kols?: number;
  /** 1–60. Default: 15. */
  window_minutes?: number;
  /** 0–100. Default: 0. */
  min_score?: number;
  /** 1–1440. Default: 30. */
  cooldown_min?: number;
  /** 0–100. Default: 20. */
  score_jump_break?: number;
  min_mc_usd?: number | null;
  max_mc_usd?: number | null;
  /** Default `websocket`. */
  delivery_mode?: DeliveryMode;
  webhook_url?: string;
}

/**
 * Which scorer components are real on RHC. Scores are comparable to the Solana
 * coordination scorer, but `earliness` is defaulted (RHC has no early-entry
 * equivalent) while `quality` is a real KOL win-rate. Each fired signal records
 * the same breakdown in its `score_inputs`.
 */
export interface RhcCoordinationAlertScoring {
  score_version: string;
  quality: string;
  earliness: string;
  note: string;
}

export interface RhcCoordinationAlertCreateResponse {
  chain: Chain;
  rule: RhcCoordinationAlertRule;
  /** Shown ONCE — null when `delivery_mode` is `websocket`. */
  webhook_secret: string | null;
  scoring: RhcCoordinationAlertScoring;
  note: string;
  _rid?: string;
}

export interface RhcCoordinationAlertGetResponse {
  chain: Chain;
  rule: RhcCoordinationAlertRule;
  _rid?: string;
}

export interface RhcCoordinationAlertUpdateParams {
  name?: string | null;
  min_kols?: number;
  window_minutes?: number;
  min_score?: number;
  cooldown_min?: number;
  score_jump_break?: number;
  min_mc_usd?: number | null;
  max_mc_usd?: number | null;
  delivery_mode?: DeliveryMode;
  webhook_url?: string | null;
  is_active?: boolean;
}

// ─── First-touch subscriptions (/rhc/kol/first-touches/subscriptions) ────────

/** Auto-classified trader style of the first-touching KOL. */
export type RhcFirstTouchStrategy = "scalper" | "day_trader" | "swing" | "inactive" | "unscored";

/**
 * Push filters. Deliberately NOT the Solana set: RHC has no scout score, so
 * `min_scout_tier` / `min_n_touches` are absent rather than silently matching
 * nothing. Unknown keys are rejected with a 400.
 */
export interface RhcFirstTouchFilters {
  /** Only this KOL's first touches (0x, 40 hex). */
  kol?: string;
  /** Minimum first-buy size in ETH (0–100000). */
  min_first_buy_eth?: number;
  /** 0–1. Win-rate on CLOSED positions; a KOL who has never sold is dropped, not counted as a loser. */
  min_kol_winrate?: number;
  strategy?: RhcFirstTouchStrategy;
  min_mc_usd?: number;
  max_mc_usd?: number;
}

export interface RhcFirstTouchSubscription {
  /** UUID. */
  id: string;
  name: string | null;
  filters: RhcFirstTouchFilters;
  delivery_mode: DeliveryMode;
  webhook_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface RhcFirstTouchSubscriptionListResponse {
  chain: Chain;
  subscriptions: RhcFirstTouchSubscription[];
  _rid?: string;
}

export interface RhcFirstTouchSubscriptionCreateParams {
  name?: string;
  /** Default `{}` — every first touch. */
  filters?: RhcFirstTouchFilters;
  /** Default `websocket`. */
  delivery_mode?: DeliveryMode;
  webhook_url?: string;
}

export interface RhcFirstTouchSubscriptionCreateResponse {
  chain: Chain;
  subscription: RhcFirstTouchSubscription;
  /** Shown ONCE — null when `delivery_mode` is `websocket`. */
  webhook_secret: string | null;
  note: string;
  _rid?: string;
}

export interface RhcFirstTouchSubscriptionGetResponse {
  chain: Chain;
  subscription: RhcFirstTouchSubscription;
  _rid?: string;
}

export interface RhcFirstTouchSubscriptionUpdateParams {
  name?: string | null;
  /** Whole-object REPLACE, not a merge — merging would make removing a filter inexpressible. */
  filters?: RhcFirstTouchFilters;
  delivery_mode?: DeliveryMode;
  webhook_url?: string | null;
  is_active?: boolean;
}

// ─── Stream token (POST /stream/token) ───────────────────────────────────────

export interface StreamToken {
  token: string;
  ws_url: string;
  /**
   * Always `null` since 2026-08-27 — stream tokens never expire. Kept for
   * wire compatibility only; never schedule a refresh from it.
   */
  expires_at: string | null;
  /** Always `null` since 2026-08-27 (see `expires_at`). */
  next_refresh_at?: string | null;
  /**
   * `true` when this call replaced the previous token (`{ rotate: true }`);
   * the previous value keeps working for 60 s.
   */
  rotated?: boolean;
  /** Human-readable lifetime statement from the server (e.g. `"never expires"`). */
  lifetime?: string;
  /** DEX firehose endpoint — present for ULTRA / BUSINESS / ENTERPRISE only. */
  dex_ws_url?: string;
  /** Connect instructions. */
  usage?: string;
  subscribe_example?: { type: "subscribe"; channels: string[] };
  /** Every channel name the stream accepts. */
  channels?: string[];
  /** rhc:token_prices subscribe help (filters.addresses required; cap per tier). */
  rhc_token_prices?: { subscribe_example: Record<string, unknown>; address_cap: number | null; coalesce_ms: number; note: string };
  /** Named-subscription help (cap per connection by tier). */
  named_subscriptions?: { subscribe_example: Record<string, unknown>; max_per_connection: number | null; note: string };
  [key: string]: unknown;
}

// ─── Client config ───────────────────────────────────────────────────────────

export interface RobinhoodConfig {
  /**
   * MadeOnSol API key (starts with `msk_`). The same key works across every tier.
   * Get a key at https://madeonsol.com/pricing.
   */
  apiKey: string;
  /** Max automatic GET retries on 429 / 5xx / network error (default: 2).
   * POST, PATCH and DELETE are sent once; failures can have an unknown outcome.
   */
  maxRetries?: number;
  /** Override the API base URL (advanced/testing). Default: https://madeonsol.com/api/v1 */
  baseUrl?: string;
}

// ─── Internal helpers ────────────────────────────────────────────────────────

function buildUrl(
  baseUrl: string,
  path: string,
  params?: Record<string, string | number | boolean | undefined>,
): string {
  const url = new URL(`${baseUrl}${path}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Bound GET transport handed to each namespace. */
type Fetcher = <T>(url: string) => Promise<T>;
/** Bound body-capable transport (POST/PATCH/DELETE). DELETE sends no body. */
type Sender = <T>(method: "POST" | "PATCH" | "DELETE", url: string, body?: unknown) => Promise<T>;

// ─── KOL namespace (client.kol) ──────────────────────────────────────────────

class KolClient {
  /**
   * Coordination alert RULES — the push form of `coordination()`. Fires when N+
   * tracked KOLs buy the same token inside a rolling window. PRO+.
   */
  readonly coordinationAlerts: CoordinationAlertsClient;
  /**
   * First-touch SUBSCRIPTIONS — the push form of `firstTouches()`. Fires when a
   * token gets its first tracked-KOL buy. ULTRA+.
   */
  readonly firstTouchSubscriptions: FirstTouchSubscriptionsClient;

  constructor(
    private readonly _fetch: Fetcher,
    private readonly _baseUrl: string,
    send: Sender,
  ) {
    this.coordinationAlerts = new CoordinationAlertsClient(_fetch, _baseUrl, send);
    this.firstTouchSubscriptions = new FirstTouchSubscriptionsClient(_fetch, _baseUrl, send);
  }

  /**
   * Live feed of KOL trades on Robinhood Chain — every buy/sell from tracked
   * Solana KOLs' verified EVM wallets, attributed to the effective trading
   * account (tx.from, or the ERC-4337 userOp sender when bundled). Tier: **BASIC**.
   * @param params Optional filters: limit (1–100), before cursor, action, kol wallet (0x), min_eth.
   */
  feed(params?: RhcKolFeedParams): Promise<RhcKolFeedResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/kol/feed", params as Record<string, string | number | undefined>));
  }

  /**
   * KOL activity leaderboard — ranked by trade count then net ETH flow. Tier: **BASIC**.
   * `sort: "winrate_7d" | "winrate_30d"` (PRO+) ranks by FIFO win rate instead
   * (rows then carry winrate / closed positions / pnl / strategy, see `scores_meta`).
   * @param params Optional: period (24h/7d/30d), limit, sort, min_closed.
   */
  leaderboard(params?: RhcKolLeaderboardParams): Promise<RhcKolLeaderboardResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/kol/leaderboard", params as Record<string, string | number | undefined>));
  }

  /**
   * Scout leaderboard — KOLs whose first touches (a buy of a token no KOL bought
   * before) drew other KOLs within 4 h, over the last 30 days. Identity is the
   * KOL, not the address. Tier: **PRO+**. `GET /rhc/kol/scouts/leaderboard`
   */
  scoutLeaderboard(params?: RhcScoutLeaderboardParams): Promise<RhcScoutLeaderboardResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/kol/scouts/leaderboard", params as Record<string, string | number | undefined>));
  }

  /**
   * Consensus tokens — bought by 2+ distinct tracked KOLs inside the window. Tier: **BASIC**.
   * @param params Optional: window (5m/15m/1h/6h/24h, default 1h).
   */
  hotTokens(params?: RhcHotTokensParams): Promise<RhcHotTokensResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/kol/hot-tokens", params as Record<string, string | undefined>));
  }

  /**
   * Single KOL profile — aggregate stats over the last 200 RHC trades plus the
   * 50 most recent. Tier: **BASIC**.
   * `include_performance: true` (PRO+) adds `performance` (FIFO win rate, PnL, strategy).
   * @param wallet KOL EVM wallet address (0x, 40 hex).
   */
  wallet(wallet: string, params?: RhcKolProfileParams): Promise<RhcKolProfileResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/kol/${encodeURIComponent(wallet)}`, params as Record<string, string | number | boolean | undefined>));
  }

  /**
   * KOL clustering — tokens bought by `min_kols`+ DISTINCT tracked KOLs inside
   * the window, ranked by KOL count then buy volume. Deeper than `hotTokens()`:
   * each row carries the per-KOL breakdown, net ETH flow, an accumulating vs
   * distributing signal, exit state, and how fast the cohort piled in
   * (`time_to_consensus_sec`). Tier: **BASIC**.
   * @param params Optional: period (1h/6h/24h/7d, default 24h), min_kols (2–50), limit (1–50), min_mc_usd / max_mc_usd (MC at the FIRST KOL buy).
   */
  coordination(params?: RhcKolCoordinationParams): Promise<RhcKolCoordinationResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/kol/coordination", params as Record<string, string | number | undefined>));
  }

  /**
   * First touches — the globally earliest buy by ANY tracked KOL per token, the
   * discovery signal. Each event carries the entry size in ETH, the MC at entry,
   * and the current + peak MC so you can score how the call aged. `limit` is
   * clamped to 20 below PRO, and `first_kol.evm_address` is ULTRA-only.
   * Tier: **BASIC**.
   * @param params Optional: limit, since, before cursor, min_eth, token_age_max_min, launchpad, min_mc_usd / max_mc_usd.
   */
  firstTouches(params?: RhcFirstTouchesParams): Promise<RhcKolFirstTouchesResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/kol/first-touches", params as Record<string, string | number | undefined>));
  }
}

// ─── Tokens namespace (client.tokens) ────────────────────────────────────────

// ── Sell quote (NOT RELEASED: SELL_QUOTE_API, default off → 404 sell_quote_not_released) ──

export interface RhcSellQuoteParams {
  /** Token amount to sell in RAW units (positive integer string, at most uint256). */
  amount: string;
}

/** One venue's exact answer or closed refusal. Every amount is null when refused (never 0 for unknown). */
export interface RhcSellQuoteVenue {
  venue_model: string;
  pool: string;
  status: "ok" | "refused";
  /** Null when ok; one closed reason when refused (OpenAPI enum). */
  reason: string | null;
  reason_detail: string | null;
  retryable: boolean;
  /** Token the seller receives; 0x0000000000000000000000000000000000000000 = native ETH. */
  quote_address: string | null;
  quote_decimals: number | null;
  /** What the seller receives, exact integer string, raw quote units. */
  amount_out_raw: string | null;
  gross_out_raw: string | null;
  fees: Record<string, string> | null;
  /** ESTIMATE from a price; never feeds amount_out_raw. */
  amount_out_eth_estimate: number | null;
  amount_out_usd_estimate: number | null;
  estimate_status: "ok" | "native_price_unavailable" | "usd_price_unavailable" | "not_applicable" | null;
  as_of_block: number | null;
  head_block: number | null;
  blocks_behind_head: number | null;
  age_ms: number | null;
  price_semantics: "snapshot_not_guaranteed";
}

export interface RhcSellQuoteResponse {
  contract: "sell-quote.v1";
  chain: "robinhood";
  address: string;
  status: "ok" | "refused";
  reason: string | null;
  reason_detail: string | null;
  retryable: boolean;
  amount_in_raw: string;
  token_decimals: number | null;
  price_semantics: "snapshot_not_guaranteed";
  /** quote address → pool with the highest amount_out_raw among ok venues. */
  best_pool_by_quote: Record<string, string>;
  quotes: RhcSellQuoteVenue[];
}

class TokensClient {
  constructor(
    private readonly _fetch: <T>(url: string) => Promise<T>,
    private readonly _baseUrl: string,
    private readonly _post: <T>(url: string, body?: unknown) => Promise<T>,
  ) {}

  /**
   * Robinhood Chain token discovery — live-priced tokens with MC, liquidity,
   * peak MC + drawdown, launchpad, and deployer tier. Tier: **PRO+**.
   * @param params Optional: limit, sort, min_mc_usd, min_liquidity_usd, launchpad.
   */
  list(params?: RhcTokensListParams): Promise<RhcTokensListResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/tokens", params as Record<string, string | number | undefined>));
  }

  /**
   * Tokenized stocks & ETFs on Robinhood Chain — every official Robinhood
   * tokenized equity (NVDA, SPY, AAPL, …) with live price / MC / liquidity and
   * 24h trades / ETH volume / buyer-seller split. **Identity is the issuer
   * BEACON, never the name**: a token is listed only if its contract is an
   * EIP-1967 beacon proxy on Robinhood's issuer beacon, read from our own node
   * — the 20 fake "GameStop • Robinhood Token" contracts never appear here.
   * 24h stats are cached 60 s. Tier: **BASIC**.
   * @param params Optional: sort (volume|trades|market_cap|last_trade|symbol), limit (≤300), symbol (exact ticker), q (substring).
   */
  equities(params?: RhcEquitiesParams): Promise<RhcEquitiesResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/equities", params as Record<string, string | number | undefined>));
  }

  /**
   * Token locks & vesting feed — newest lock / vesting contracts CREATED on
   * chain across all tokens, decoded from the locker contracts' own events on
   * our node. Each row carries the on-chain schedule, a live derived view
   * (`locked_*`, `unlocked_*`, `next_unlock`, `status`, countdowns) and
   * provenance (`provider.identity`: verified / compatible / unverified;
   * `explorer` links). **Create-only**: withdrawals are not tracked
   * (`withdrawn` is null, `coverage.withdrawals_tracked: false`). LP locks are
   * excluded unless `subject: "lp" | "all"` and never claim usd / pct. Amounts
   * are raw base units as STRINGS. Cursor: `pagination.next_cursor` (or
   * `next_since` to poll). Tier: **PRO+**. `GET /rhc/tokens/locks`
   */
  locksFeed(params?: RhcTokenLocksParams): Promise<RhcTokenLocksResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/tokens/locks", params as Record<string, string | number | undefined>));
  }

  /**
   * Every lock / vesting contract on ONE token with a live summary: locked /
   * deposited (raw + ui + usd + % of supply), `unlocking_7d` / `unlocking_30d`,
   * nearest `next_unlock`, `active_cancelable_by_sender`, counts by family /
   * kind; LP locks counted apart. Tier: **PRO+**. `GET /rhc/tokens/{address}/locks`
   */
  locks(address: string, params?: RhcTokenLockSummaryParams): Promise<RhcTokenLockSummaryResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/locks`, params as Record<string, string | number | undefined>));
  }

  /**
   * Upcoming unlock EVENTS across all active lock / vesting contracts — each
   * contract's next cliff / tranche / final unlock inside the window with the
   * event amount and the contract's total release over the window. Token
   * subject only. Tier: **PRO+**. `GET /rhc/tokens/unlocks`
   */
  unlocks(params?: RhcTokenUnlocksParams): Promise<RhcTokenUnlocksResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/tokens/unlocks", params as Record<string, string | number | undefined>));
  }

  /**
   * First buyers of a token, ranked, with still-holding status. Tier: **PRO+**.
   * `GET /rhc/tokens/{address}/early-buyers`
   */
  earlyBuyers(address: string, params?: RhcEarlyBuyersParams): Promise<RhcEarlyBuyersResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/early-buyers`, params as Record<string, string | number | boolean | undefined>));
  }

  /**
   * Every stored KOL trade on one token, newest first, keyset paged with
   * `next_cursor`. `include_balances: true` (PRO+) adds `balances`: current
   * balanceOf(token) per KOL address on the page from our node (a failed read is
   * `unverified`, never 0). Tier: **BASIC** (5-minute delay, 20 rows).
   * `GET /rhc/tokens/{address}/kol-trades`
   */
  kolTrades(address: string, params?: RhcTokenKolTradesParams): Promise<RhcTokenKolTradesResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/kol-trades`, params as Record<string, string | number | boolean | undefined>));
  }

  /**
   * Full snapshot for one token — metadata, live price/MC/FDV, peak + drawdown,
   * deployer reputation, KOL activity, and pool inventory. Tier: **BASIC**.
   * @param address Token address (0x, 40 hex).
   */
  get(address: string): Promise<RhcTokenSnapshot> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}`));
  }

  /**
   * 1-minute OHLC candles — price + market-cap OHLC, close liquidity, volume
   * with buy/sell split, and trade counts. Tier: **PRO+**.
   * @param address Token address (0x, 40 hex).
   * @param params Optional: limit (1–1000, default 240), from, to.
   */
  candles(address: string, params?: RhcCandlesParams): Promise<RhcCandlesResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/candles`, params as Record<string, string | number | undefined>));
  }

  /**
   * KOL consensus on a token — distinct KOL buyers vs sellers, exit rate, net
   * ETH flow, median entry MC, first touch. ULTRA adds buyer/exited wallet lists.
   * Tier: **PRO+**.
   * @param address Token address (0x, 40 hex).
   */
  kolConsensus(address: string): Promise<RhcKolConsensusResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/kol-consensus`));
  }

  /**
   * Early-buyer quality — a 0–100 read on the first-20 buyer cohort (win-rate,
   * KOL presence, bot-domination, bundle-buyer legs, dump-cluster ensemble).
   * Tier: **BASIC**.
   * @param address Token address (0x, 40 hex).
   */
  buyerQuality(address: string, params?: RhcBuyerQualityParams): Promise<RhcBuyerQualityResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/buyer-quality`, params as Record<string, string | number | boolean | undefined>));
  }

  /**
   * Launch-bundle detection — flags a same-block early-buyer cluster (3+ first
   * buys in one block) and reports how much of what it bought it still holds.
   * Field-gated by tier: BASIC scalar; PRO top-10 wallets; ULTRA full cohort + identity.
   * Tier: **BASIC**.
   * @param address Token address (0x, 40 hex).
   */
  bundle(address: string, params?: RhcBundleParams): Promise<RhcBundleResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/bundle`, params as Record<string, string | number | boolean | undefined>));
  }

  /**
   * Every coordinated buy cluster in a window, the launch bundle AND clusters
   * that enter later: blocks where `min_wallets` or more distinct trading
   * accounts bought the token. `include_balances: true` adds `held_now` to the 3
   * most recent clusters. Tier: **PRO+**. `GET /rhc/tokens/{address}/bundles`
   */
  bundleClusters(address: string, params?: RhcTokenBundleClustersParams): Promise<RhcTokenBundleClustersResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/bundles`, params as Record<string, string | number | boolean | undefined>));
  }

  /**
   * ONE figure: the share of supply held RIGHT NOW by every bundle wallet
   * (launch bundle plus every cluster in the window, each wallet once), from
   * balanceOf on our node. Null unless every wallet was read. Cached 30 s.
   * Tier: **PRO+**. `GET /rhc/tokens/{address}/bundle-share`
   */
  bundleShare(address: string, params?: RhcTokenBundleShareParams): Promise<RhcTokenBundleShareResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/bundle-share`, params as Record<string, string | number | undefined>));
  }

  /**
   * Top traders of one token, ranked by REALIZED ETH flow (sell − buy).
   *
   * `net_eth` is not PnL: it does not value a trader's remaining bag, so a wallet
   * that bought and still holds ranks last. Use `wallet.pnl()` for FIFO
   * cost-basis PnL. Rows are enriched with wallet reputation (win-rate, bot
   * heuristic, KOL identity), dump-cluster membership and early-buyer rank.
   * Tier: **PRO+** (50 rows; ULTRA/BUSINESS raises the cap to 200).
   * @param address Token address (0x, 40 hex).
   */
  topTraders(address: string, params?: RhcTopTradersParams): Promise<RhcTopTradersResponse> {
    const { respondAsync, ...rest } = params ?? {};
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/top-traders`, {
      ...(rest as Record<string, string | number | undefined>),
      async: respondAsync ? "true" : undefined,
    }));
  }

  /**
   * Poll a queued top-traders FIFO computation. `jobKey` is `fifo_job.job_key`
   * from a `topTraders()` answer with `fifo_status: "pending"`. One read, never
   * queues work. Only `status: "ready"` (`complete: true`) carries rows;
   * `pending` (HTTP 202, poll again after `retry_after_seconds`), `failed`,
   * `expired` and `unknown` resolve normally with `traders: []`, never zeros.
   * Accounts without the async FIFO outcome get 404 `fifo_async_not_enabled`.
   * Key mode only. Tier: **PRO+**. `GET /rhc/fifo-jobs/{job_key}`
   */
  fifoJob(jobKey: string): Promise<RhcFifoJobResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/fifo-jobs/${encodeURIComponent(jobKey)}`));
  }

  /**
   * Include-scoped token intelligence for terminal panels (live since
   * 2026-10-10). Name every module you render (no default; at most 5 modules
   * and total cost 8). Each module carries its own `status` (ready /
   * partial_history / unverified / unavailable / timeout), the source's
   * `as_of`, `provenance` and history coverage; one module failing never fails
   * or zeroes another, and a module without a real answer carries no `data`.
   * The whole call counts as one API call. Key mode only. Tier: **PRO+**.
   * `GET /rhc/tokens/{address}/intelligence`
   */
  intelligence(address: string, params: RhcTokenIntelligenceParams): Promise<RhcTokenIntelligenceResponse> {
    const include = typeof params.include === "string" ? params.include : params.include.join(",");
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/intelligence`, { include }));
  }
  /**
   * NOT RELEASED (server flag SELL_QUOTE_API off → HTTP 404 `sell_quote_not_released`).
   * Exact Robinhood Chain sell quote per venue: what a seller of `amount` raw token units receives on each
   * known venue, in the quote token's raw units (`quote_address`, zero address = native ETH; `quote_decimals`),
   * simulated at one pinned block `as_of_block` (`price_semantics: "snapshot_not_guaranteed"`). An unproven
   * venue is `status: "refused"` with a closed `reason` and null amounts. ETH/USD values are estimates.
   * Key mode only. Tier provisional (PRO+).
   * `GET /rhc/tokens/{address}/sell-quote`
   * @param params `amount`: raw token units as a positive integer string (at most uint256).
   */
  sellQuote(address: string, params: RhcSellQuoteParams): Promise<RhcSellQuoteResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/sell-quote`, { amount: params.amount }));
  }

  /**
   * Net buy/sell flow split by mutually-exclusive trader cohort.
   *
   * Sign convention: `net_eth = sell − buy`, so a POSITIVE value means the cohort
   * DISTRIBUTED (took ETH out) and negative means it accumulated. Cohort ladder
   * order is the priority order: kol → bot → dump_cluster → early_buyer →
   * unprofiled → smart_money → retail. Tier: **PRO+**.
   * @param address Token address (0x, 40 hex).
   * @param window Lookback window. Default "24h".
   */
  flow(address: string, window?: RhcFlowWindow): Promise<RhcFlowResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/flow`, { window }));
  }

  /**
   * Peak market cap, drawdown from peak, and the running high-water curve.
   *
   * Returns TWO peaks because they disagree: `peak_mc_usd_recorded` is the stored
   * high-water mark that deployer runner-rate and the $40K graduation bar key
   * off, and `peak_mc_usd_observed` is the max of 1-minute candle highs —
   * trade-level truth, always ≥ recorded, because the recorded value is sampled
   * from write batches and can miss an intra-batch spike. Candle history starts
   * 2026-07-15; `observed_covers_full_history` says whether the observed figure
   * spans the token's whole life. Tier: **PRO+**.
   * @param address Token address (0x, 40 hex).
   */
  peakHistory(address: string, params?: RhcPeakHistoryParams): Promise<RhcPeakHistoryResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/peak-history`, params as Record<string, string | number | undefined>));
  }

  /**
   * EVM-native risk assessment, computed LIVE against the Robinhood Chain node.
   *
   * This is NOT the Solana risk model — EVM has no mint or freeze authority, and
   * only ~2% of Robinhood Chain tokens even expose an owner function, so an
   * absent capability flag is the norm rather than a safety signal. The
   * discriminating signals are proxy upgradeability, LP custody and above all
   * **sellability**, which is simulated at the chain head and never cached
   * (whether a token can be sold changes the moment an owner flips a setting).
   * Tier: **PRO+**.
   * @param address Token address (0x, 40 hex).
   */
  risk(address: string): Promise<RhcRiskResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/risk`));
  }

  /**
   * Exact holder set and concentration, folded from ERC-20 Transfer logs.
   *
   * Not trade-derived — balances come from log replay and are reconciled against
   * on-chain `totalSupply()` at a pinned block. **Check `verified` first**: false
   * means the reconstruction is incomplete for that token and the response says
   * why. Concentration EXCLUDES liquidity pools and burn addresses from the
   * circulating denominator (the largest holder is otherwise the token's own
   * pool) and reports them as `pool_held_pct` / `burned_pct`. Balances are raw
   * uint256 returned as decimal STRINGS to preserve precision.
   * `holder_growth.{1h,24h,7d}` adds entered / entered_still_holding / exited /
   * net (≈ Δ holder_count) per window, read from the same log fold.
   * Tier: **PRO+** (50 rows; ULTRA/BUSINESS raises the cap to 200).
   * @param address Token address (0x, 40 hex).
   */
  holders(address: string, params?: RhcHoldersParams): Promise<RhcHoldersResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/tokens/${encodeURIComponent(address)}/holders`, params as Record<string, string | number | boolean | undefined>));
  }

  /**
   * Up to 50 tokens in ONE call — metadata, live price/MC/FDV/liquidity, peak MC,
   * primary DEX, and the deployer reputation block. Set-based server-side (three
   * queries regardless of batch size), not a fan-out of `get()`. Every requested
   * address is echoed back — unknown ones as `{ found: false }` — so positions
   * line up with what you sent. Narrower than `get()` on purpose: it does NOT
   * bundle buyer-quality; use `batchBuyerQuality()` for that. Tier: **BASIC**.
   * @param addresses 1–50 token addresses (0x, 40 hex). Duplicates are de-duplicated server-side.
   */
  batch(addresses: string[]): Promise<RhcTokenBatchResponse> {
    return this._post(buildUrl(this._baseUrl, "/rhc/token/batch"), { addresses });
  }

  /**
   * Early-buyer quality for several tokens in one call — the batched form of
   * `buyerQuality()`. A token that fails to score degrades to an entry carrying
   * `error` instead of failing the batch. Tier: **BASIC**.
   *
   * **The cap is 20, not the Solana batch cap of 50** — RHC buyer-quality is a
   * per-token cohort computation (ordered early-buyer scan + bundle detection +
   * alpha/cluster joins), not one set-based query, so 50 would mean ~200
   * round-trips behind a single request. The cap is echoed as `max_addresses`.
   * @param addresses 1–20 token addresses (0x, 40 hex).
   */
  batchBuyerQuality(addresses: string[]): Promise<RhcBatchBuyerQualityResponse> {
    return this._post(buildUrl(this._baseUrl, "/rhc/tokens/batch/buyer-quality"), { addresses });
  }
}

// ─── Deployer Hunter namespace (client.deployerHunter) ───────────────────────

class DeployerHunterClient {
  constructor(private readonly _fetch: <T>(url: string) => Promise<T>, private readonly _baseUrl: string) {}

  /**
   * Deployer reputation leaderboard — ranked over a 5-min-refresh rollup of every
   * launchpad token indexed (40k+ deployers). Tier: **BASIC**.
   *
   * Tier semantics (migrations 267 + 269): `elite` / `good` are earned on the
   * $100K `runner_rate` **and** require 24h of deployer history — the $40K bar
   * proved farmable by operators mass-relaunching one ticker across rotating
   * wallets. `graduation_rate` still means the $40K bar and is still returned,
   * but it no longer sets the tier; `spammer` is the one label that still keys
   * off it. Call `stats()` for the thresholds in force.
   * @param params Optional: sort, tier, min_tokens, limit (1–50), offset.
   */
  leaderboard(params?: RhcDeployerLeaderboardParams): Promise<RhcDeployerLeaderboardResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/deployer-hunter/leaderboard", params as Record<string, string | number | undefined>));
  }

  /**
   * Single deployer profile — full reputation row plus their 50 most recent
   * tokens enriched with live + peak MC. Unknown wallets return 200 with
   * `is_deployer: false`. Tier: **BASIC**.
   * @param address Deployer EVM wallet address (0x, 40 hex).
   */
  profile(address: string): Promise<RhcDeployerProfileResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/deployer-hunter/${encodeURIComponent(address)}`));
  }

  /**
   * Is this deployer getting better or worse? Current + longest hit/miss streaks,
   * a rolling 10-launch success curve, best/worst stretches, deploy cadence, and
   * how many launches they burn between a miss and the next hit. Tier: **BASIC**.
   *
   * The per-token success event is the **$40K peak-MC graduation** (echoed as
   * `success_metric`), deliberately NOT the $100K runner bar that migrations
   * 267 + 269 moved TIERS onto — $100K is rare enough that most deployers would
   * return an all-zero curve, and a trajectory needs events to have a shape.
   * Analysis is capped at 500 launches; `truncated` says whether the curve is
   * the whole story. Unknown wallets return 200 with `is_deployer: false`.
   * @param address Deployer EVM wallet address (0x, 40 hex).
   */
  trajectory(address: string): Promise<RhcDeployerTrajectoryResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/deployer-hunter/${encodeURIComponent(address)}/trajectory`));
  }

  /**
   * One deployer's full paginated launch history, enriched with live MC, peak MC
   * and liquidity. `profile()` caps `recent_tokens` at 50 and is a point-in-time
   * read — this is the enumerable list with limit/offset and `has_more`.
   * Tier: **BASIC**.
   *
   * Note `sort: "peak_mc_usd"` orders the fetched PAGE only (the response echoes
   * `sort_scope: "page"`), because peak MC lives in another table — it is not a
   * global top-tokens ranking. Use `bestTokens()` for a real ranking.
   * @param address Deployer EVM wallet address (0x, 40 hex).
   * @param params Optional: limit (1–100, default 50), offset, sort (first_seen_at | peak_mc_usd).
   */
  tokens(address: string, params?: RhcDeployerTokensParams): Promise<RhcDeployerTokensResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/deployer-hunter/${encodeURIComponent(address)}/tokens`, params as Record<string, string | number | boolean | undefined>));
  }

  /**
   * A developer's launches and own-token buys/sells as one timeline, newest
   * first, keyset paged with `next_cursor`. `event_id` equals the
   * `rhc:dev_activity` WS id. Transfers and linked wallets are not included
   * (see `coverage`). Tier: **PRO+**. `GET /rhc/deployer-hunter/{address}/activity`
   */
  activity(address: string, params?: RhcDeployerActivityParams): Promise<RhcDeployerActivityResponse> {
    const q = params ? { ...params, types: Array.isArray(params.types) ? params.types.join(",") : params.types } : undefined;
    return this._fetch(buildUrl(this._baseUrl, `/rhc/deployer-hunter/${encodeURIComponent(address)}/activity`, q as Record<string, string | number | undefined>));
  }

  /**
   * Full token-deploy history for one deployer plus their reputation row.
   * Tier: **PRO+** — the point-in-time `profile()` stays BASIC. RHC has no
   * per-day reputation snapshots, so this is a deploy history, not a daily tier
   * time-series; for the shape-over-time read use `trajectory()`.
   * @param address Deployer EVM wallet address (0x, 40 hex).
   * @param params Optional: limit (1–1000, default 100), offset (0–100000).
   */
  history(address: string, params?: RhcDeployerHistoryParams): Promise<RhcDeployerHistoryResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/deployer-hunter/${encodeURIComponent(address)}/history`, params as Record<string, string | number | undefined>));
  }

  /**
   * The highest-peaking tokens launched by REPUTABLE (good/elite) deployers in a
   * window — "what did the deployers worth tracking actually produce". Gated on
   * reputation rather than raw peak MC; the unfiltered version is
   * `client.tokens.list({ sort: "peak_mc" })`. Tier: **BASIC**.
   *
   * Reputation here is the $100K `runner_rate` tier (+ 24h of deployer history),
   * not `graduation_rate`. If `truncated` is true the top-N was drawn from the
   * 1000 most RECENT launches in the period rather than the whole period.
   * @param params Optional: period (24h/7d/30d/all, default 7d), limit (1–50, default 10).
   */
  bestTokens(params?: RhcBestTokensParams): Promise<RhcBestTokensResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/deployer-hunter/best-tokens", params as Record<string, string | number | undefined>));
  }

  /**
   * Chain-wide deployer reputation summary — population and token count per tier,
   * the reputable-deployer count, spam token share, and 24h/7d alert volume: the
   * denominator for any "is this deployer rare?" question. Tier: **BASIC**.
   *
   * Also returns `tier_rules`, the thresholds actually in force, so you can read
   * what `elite` currently means instead of guessing from the label — `elite` /
   * `good` are earned on the $100K `runner_rate` plus 24h of deployer history
   * (migrations 267 + 269), while `spammer` still keys off `graduation_rate`.
   */
  stats(): Promise<RhcDeployerStatsResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/deployer-hunter/stats"));
  }

  /**
   * Deployer signal feed — new deploys and graduations from tracked deployers,
   * newest first. Tier: **BASIC** (ULTRA gets the full limit; BASIC/PRO share a
   * 50-alert cap). Poll forward with `since: next_event_at`, page back with
   * `before: next_before`.
   *
   * Two things worth knowing. **Tradability is filtered by default**: alerts on
   * tokens with `liquidity_usd` under $100 — unknown liquidity included, since on
   * RHC that usually means a drained pool — are dropped, because a $45K-MC alert
   * on a $68 pool is not a signal. Pass `include_untradeable: true` for the raw
   * tape; the active setting is echoed as `tradability_filter`. And **`tier` is
   * resolved at read time** from the live reputation view, so an alert can never
   * advertise a reputation the deployer has since lost — the snapshot comes back
   * as `tier_at_alert` with `tier_is_stale` flagging drift, and `deployer_tier`
   * filters on the resolved value.
   * @param params Optional: deployer_tier, priority, alert_type, launchpad, min_mc, limit, offset, since, before, include_untradeable.
   */
  alerts(params?: RhcDeployerAlertsParams): Promise<RhcDeployerAlertsResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/deployer-hunter/alerts", params as Record<string, string | number | boolean | undefined>));
  }

  /**
   * Recent graduations, newest peak first, with token metadata and the deployer's
   * tier. On RHC a graduation is the **$40K peak-MC milestone**, not a
   * bonding-curve completion — noxa/pons/clanker launch direct-to-DEX with no
   * curve — so the set is defined purely by peak MC. `min_peak` only raises that
   * floor. Tier: **BASIC**.
   * @param params Optional: deployer_tier, min_peak, limit (1–200, default 50).
   */
  recentBonds(params?: RhcRecentBondsParams): Promise<RhcRecentBondsResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/deployer-hunter/recent-bonds", params as Record<string, string | number | undefined>));
  }
}

// ─── Copy-trade rules namespace (client.copyTrade) ───────────────────────────

/**
 * Server-side copy-trade rules: MadeOnSol watches the Robinhood Chain tape and
 * pushes you a signal when a wallet you follow trades — webhook, WebSocket, or
 * both. **Quotas are per chain**: RHC rules never consume your Solana budget.
 * Tier: **PRO+**.
 */
class CopyTradeClient {
  constructor(
    private readonly _fetch: Fetcher,
    private readonly _baseUrl: string,
    private readonly _send: Sender,
  ) {}

  /**
   * Your Robinhood Chain copy-trade rules. Tier: **PRO+**.
   * `GET /rhc/copytrade/subscriptions`
   */
  list(): Promise<RhcCopyTradeListResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/copytrade/subscriptions"));
  }

  /**
   * Create a copy-trade rule — fires when one of `source_wallets` trades on RHC.
   *
   * Sizes are **ETH, not SOL**, and there is deliberately **no market-cap band**:
   * the RHC trade event carries no market cap, so a band could only be a
   * per-event DB lookup in the hot path of a ~3.3M-trades/day chain. The response
   * carries `webhook_secret` **once** — store it, it is never shown again.
   * Tier: **PRO+**. `POST /rhc/copytrade/subscriptions`
   */
  create(params: RhcCopyTradeCreateParams): Promise<RhcCopyTradeCreateResponse> {
    return this._send("POST", buildUrl(this._baseUrl, "/rhc/copytrade/subscriptions"), params);
  }

  /**
   * Fetch one copy-trade rule. Tier: **PRO+**.
   * `GET /rhc/copytrade/subscriptions/{id}`
   * @param id Numeric rule id.
   */
  get(id: number): Promise<RhcCopyTradeGetResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/copytrade/subscriptions/${id}`));
  }

  /**
   * Partially update a copy-trade rule. The per-tier wallet cap is re-checked, so
   * a PRO rule cannot be PATCHed past its limit. Tier: **PRO+**.
   * `PATCH /rhc/copytrade/subscriptions/{id}`
   * @param id Numeric rule id.
   */
  update(id: number, params: RhcCopyTradeUpdateParams): Promise<RhcCopyTradeGetResponse> {
    return this._send("PATCH", buildUrl(this._baseUrl, `/rhc/copytrade/subscriptions/${id}`), params);
  }

  /**
   * Delete a copy-trade rule (its fired signals cascade). Tier: **PRO+**.
   * `DELETE /rhc/copytrade/subscriptions/{id}`
   * @param id Numeric rule id.
   */
  delete(id: number): Promise<RhcDeletedResponse> {
    return this._send("DELETE", buildUrl(this._baseUrl, `/rhc/copytrade/subscriptions/${id}`));
  }

  /**
   * Fire history for your copy-trade rules — the catch-up path when a webhook was
   * missed or the WS channel dropped. Retained 7 days. Tier: **PRO+**.
   * `GET /rhc/copytrade/signals`
   * @param params Optional: subscription_id, since (ISO 8601), limit (1–500).
   */
  signals(params?: RhcCopyTradeSignalsParams): Promise<RhcCopyTradeSignalsResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/copytrade/signals", params as Record<string, string | number | undefined>));
  }
}

// ─── Price alerts namespace (client.priceAlerts) ─────────────────────────────

/**
 * Market-cap dip/recovery alerts on Robinhood Chain tokens. Quota is per chain.
 *
 * **RHC alerts are event-driven off each RHC trade (`rhc:dex_trade`), with
 * price-table polls as a safety net — latency is a few seconds, not sub-second
 * like the Solana ones.** Every create response spells this out in its
 * `evaluation` block. Tier: **PRO+**.
 */
class PriceAlertsClient {
  constructor(
    private readonly _fetch: Fetcher,
    private readonly _baseUrl: string,
    private readonly _send: Sender,
  ) {}

  /**
   * Your Robinhood Chain price alerts. Tier: **PRO+**. `GET /rhc/price-alerts`
   */
  list(): Promise<RhcPriceAlertListResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/price-alerts"));
  }

  /**
   * Create a price alert. The baseline MC is captured **now**, so the alert is a
   * delta from the moment you set it, and the token must already be tracked with
   * a market cap (else 400). Alerts self-expire after 30 days.
   * Tier: **PRO+**. `POST /rhc/price-alerts`
   */
  create(params: RhcPriceAlertCreateParams): Promise<RhcPriceAlertCreateResponse> {
    return this._send("POST", buildUrl(this._baseUrl, "/rhc/price-alerts"), params);
  }

  /**
   * Fetch one price alert. Tier: **PRO+**. `GET /rhc/price-alerts/{id}`
   * @param id Numeric alert id.
   */
  get(id: number): Promise<RhcPriceAlertGetResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/price-alerts/${id}`));
  }

  /**
   * Update a price alert. Only `name`, `delivery_mode`, `webhook_url` and
   * `is_active` are mutable — retuning a threshold mid-flight would make the
   * alert's recorded events uninterpretable, so delete and recreate instead.
   * Tier: **PRO+**. `PATCH /rhc/price-alerts/{id}`
   * @param id Numeric alert id.
   */
  update(id: number, params: RhcPriceAlertUpdateParams): Promise<RhcPriceAlertGetResponse> {
    return this._send("PATCH", buildUrl(this._baseUrl, `/rhc/price-alerts/${id}`), params);
  }

  /**
   * Delete a price alert (its events cascade). Tier: **PRO+**.
   * `DELETE /rhc/price-alerts/{id}`
   * @param id Numeric alert id.
   */
  delete(id: number): Promise<RhcDeletedResponse> {
    return this._send("DELETE", buildUrl(this._baseUrl, `/rhc/price-alerts/${id}`));
  }

  /**
   * Dip and recovery events for your price alerts — the catch-up path for a
   * missed webhook or a dropped WS channel. Retained 30 days. Tier: **PRO+**.
   * `GET /rhc/price-alerts/events`
   * @param params Optional: alert_id, event_type (dip | recovery), since, limit (1–500).
   */
  events(params?: RhcPriceAlertEventsParams): Promise<RhcPriceAlertEventsResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/price-alerts/events", params as Record<string, string | number | undefined>));
  }
}

// ─── Coordination alert rules namespace (client.kol.coordinationAlerts) ──────

/**
 * Push rules over KOL coordination — fire when N+ distinct tracked KOLs buy the
 * same token inside a rolling window. The polling read is
 * `client.kol.coordination()`. Quota is per chain. Tier: **PRO+**.
 */
class CoordinationAlertsClient {
  constructor(
    private readonly _fetch: Fetcher,
    private readonly _baseUrl: string,
    private readonly _send: Sender,
  ) {}

  /**
   * Your RHC coordination rules. Tier: **PRO+**.
   * `GET /rhc/kol/coordination/alerts`
   */
  list(): Promise<RhcCoordinationAlertListResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/kol/coordination/alerts"));
  }

  /**
   * Create a coordination rule.
   *
   * Scoring is the shared v1 scorer, so the number is comparable to Solana, but
   * `earliness` is **defaulted** on RHC (there is no early-entry equivalent)
   * while `quality` is a real KOL win-rate — the response's `scoring` block
   * records which components are real, and every fired signal repeats it in
   * `score_inputs`. Tier: **PRO+**. `POST /rhc/kol/coordination/alerts`
   */
  create(params: RhcCoordinationAlertCreateParams): Promise<RhcCoordinationAlertCreateResponse> {
    return this._send("POST", buildUrl(this._baseUrl, "/rhc/kol/coordination/alerts"), params);
  }

  /**
   * Fetch one coordination rule. Tier: **PRO+**.
   * `GET /rhc/kol/coordination/alerts/{id}`
   * @param id Rule UUID.
   */
  get(id: string): Promise<RhcCoordinationAlertGetResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/kol/coordination/alerts/${encodeURIComponent(id)}`));
  }

  /**
   * Partially update a coordination rule. Tier: **PRO+**.
   * `PATCH /rhc/kol/coordination/alerts/{id}`
   * @param id Rule UUID.
   */
  update(id: string, params: RhcCoordinationAlertUpdateParams): Promise<RhcCoordinationAlertGetResponse> {
    return this._send("PATCH", buildUrl(this._baseUrl, `/rhc/kol/coordination/alerts/${encodeURIComponent(id)}`), params);
  }

  /**
   * Delete a coordination rule (its cooldown state and fired signals cascade).
   * Tier: **PRO+**. `DELETE /rhc/kol/coordination/alerts/{id}`
   * @param id Rule UUID.
   */
  delete(id: string): Promise<RhcDeletedResponse> {
    return this._send("DELETE", buildUrl(this._baseUrl, `/rhc/kol/coordination/alerts/${encodeURIComponent(id)}`));
  }
}

// ─── First-touch subscriptions namespace (client.kol.firstTouchSubscriptions) ─

/**
 * Push subscriptions over KOL first touches — fire when a token gets its FIRST
 * buy from any tracked KOL. The polling read is `client.kol.firstTouches()`.
 * Quota is per chain. Tier: **ULTRA+**.
 */
class FirstTouchSubscriptionsClient {
  constructor(
    private readonly _fetch: Fetcher,
    private readonly _baseUrl: string,
    private readonly _send: Sender,
  ) {}

  /**
   * Your RHC first-touch subscriptions. Tier: **ULTRA+**.
   * `GET /rhc/kol/first-touches/subscriptions`
   */
  list(): Promise<RhcFirstTouchSubscriptionListResponse> {
    return this._fetch(buildUrl(this._baseUrl, "/rhc/kol/first-touches/subscriptions"));
  }

  /**
   * Create a first-touch subscription.
   *
   * The filter set is deliberately **not** the Solana one: RHC has no scout
   * score, so `min_scout_tier` / `min_n_touches` are absent rather than silently
   * matching nothing — `min_kol_winrate` (win-rate on CLOSED positions) and
   * `strategy` are the quality gates. Unknown filter keys are **rejected with a
   * 400**, not ignored. Tier: **ULTRA+**.
   * `POST /rhc/kol/first-touches/subscriptions`
   */
  create(params: RhcFirstTouchSubscriptionCreateParams): Promise<RhcFirstTouchSubscriptionCreateResponse> {
    return this._send("POST", buildUrl(this._baseUrl, "/rhc/kol/first-touches/subscriptions"), params);
  }

  /**
   * Fetch one first-touch subscription. Tier: **ULTRA+**.
   * `GET /rhc/kol/first-touches/subscriptions/{id}`
   * @param id Subscription UUID.
   */
  get(id: string): Promise<RhcFirstTouchSubscriptionGetResponse> {
    return this._fetch(buildUrl(this._baseUrl, `/rhc/kol/first-touches/subscriptions/${encodeURIComponent(id)}`));
  }

  /**
   * Update a first-touch subscription. `filters` is a whole-object **replace**,
   * not a merge — merging would make "remove this filter" inexpressible.
   * Tier: **ULTRA+**. `PATCH /rhc/kol/first-touches/subscriptions/{id}`
   * @param id Subscription UUID.
   */
  update(id: string, params: RhcFirstTouchSubscriptionUpdateParams): Promise<RhcFirstTouchSubscriptionGetResponse> {
    return this._send("PATCH", buildUrl(this._baseUrl, `/rhc/kol/first-touches/subscriptions/${encodeURIComponent(id)}`), params);
  }

  /**
   * Delete a first-touch subscription. Tier: **ULTRA+**.
   * `DELETE /rhc/kol/first-touches/subscriptions/{id}`
   * @param id Subscription UUID.
   */
  delete(id: string): Promise<RhcDeletedResponse> {
    return this._send("DELETE", buildUrl(this._baseUrl, `/rhc/kol/first-touches/subscriptions/${encodeURIComponent(id)}`));
  }
}

// ─── Stream namespace (client.stream) ────────────────────────────────────────

/**
 * Wallet intelligence + the per-chain wallet watchlist.
 *
 * `profile`, `pnl` and `positions` are served from ONE shared 90-day snapshot
 * cache, so calling all three on the same address costs roughly one
 * computation rather than three — `cache_hit` tells you which call paid for
 * it. Every amount is ETH.
 */
class WalletClient {
  constructor(
    private readonly _request: <T>(url: string) => Promise<T>,
    private readonly _baseUrl: string,
    private readonly _send: Sender,
  ) {}

  /**
   * Any Robinhood Chain wallet's 90-day trading profile — FIFO cost-basis PnL,
   * per-token breakdown, recent trades, and a reputation block (tracked KOL,
   * known deployer + tier, alpha-ranked, dump-cluster member, early-buyer
   * count). Tier: **PRO+**.
   * @param address Wallet EVM address (0x, 40 hex). Case-insensitive.
   */
  profile(address: string): Promise<RhcWalletProfileResponse> {
    return this._request(buildUrl(this._baseUrl, `/rhc/wallet/${encodeURIComponent(address)}`));
  }

  /**
   * Full FIFO cost-basis PnL over 90 days: realized/unrealized split, a daily
   * realized curve, every closed position with ROI and hold time, and open
   * positions marked to the current price. Same FIFO implementation as the
   * Solana wallet PnL endpoint, so the two chains compare directly.
   * Tier: **PRO+**.
   * @param address Wallet EVM address (0x, 40 hex).
   * @param params `{ scope: "recent" }` computes from only the most recent trades (`trade_cap`, `truncated_by`, `covers_full_window`).
   */
  pnl(address: string, params?: RhcWalletPnlParams): Promise<RhcWalletPnlResponse> {
    return this._request(buildUrl(this._baseUrl, `/rhc/wallet/${encodeURIComponent(address)}/pnl`, params as Record<string, string | number | undefined>));
  }

  /**
   * Only what the wallet still holds, marked to the current price — the same
   * FIFO pass as {@link pnl} without the curve and closed positions. Check
   * `liquidity_basis` before sizing an exit: `v4_virtual_ceiling` is a
   * bonding-curve ceiling, not withdrawable TVL. Tier: **PRO+**.
   * @param address Wallet EVM address (0x, 40 hex).
   */
  positions(address: string): Promise<RhcWalletPositionsResponse> {
    return this._request(buildUrl(this._baseUrl, `/rhc/wallet/${encodeURIComponent(address)}/positions`));
  }

  /**
   * One wallet's swaps, newest first, keyset-paginated on `next_before`.
   * Filters by WALLET — the root `trades({ token })` filters the global tape
   * by TOKEN, which is a different index path. Tier: **PRO+**.
   * @param address Wallet EVM address (0x, 40 hex).
   * @param params Optional: limit, before cursor, since, action, token.
   */
  trades(address: string, params?: RhcWalletTradesParams): Promise<RhcWalletTradesResponse> {
    return this._request(
      buildUrl(this._baseUrl, `/rhc/wallet/${encodeURIComponent(address)}/trades`, params as Record<string, string | number | undefined>),
    );
  }

  /**
   * Shared-funder evidence for a tracked wallet: addresses that sent a
   * qualifying native ETH or ERC-20 transfer to this wallet AND to other
   * tracked wallets, plus the additive `direct_funding` block. Evidence of a
   * funding connection — not proof of common ownership. Forward-looking
   * coverage from monitoring start; internal ETH transfers are not observed.
   * Tier: **PRO+**; `relationships` counts inside `direct_funding` are
   * **ULTRA+** only. A 503 with `code: funding_data_unavailable` is a data
   * error, not an empty result.
   * @param address Wallet EVM address (0x, 40 hex). Case-insensitive.
   * @param params Optional: limit (1–20), offset (0–100).
   */
  funding(address: string, params?: RhcWalletFundingParams): Promise<RhcWalletFundingResponse> {
    return this._request(
      buildUrl(this._baseUrl, `/rhc/wallet/${encodeURIComponent(address)}/funding`, params as Record<string, string | number | undefined>),
    );
  }

  /**
   * Your Robinhood Chain watchlist. Quotas are **per chain** — PRO 50 /
   * ULTRA 100 / BUSINESS 500 RHC wallets, independent of your Solana
   * watchlist. Tier: **PRO+**.
   */
  watchlist(): Promise<RhcWalletTrackerListResponse> {
    return this._request(buildUrl(this._baseUrl, "/rhc/wallet-tracker/watchlist"));
  }

  /**
   * Track a wallet. Stored lowercase so it matches `rhc_trades.trader_eoa` —
   * a checksummed `0xAbC…` would join to nothing and look permanently silent.
   * 409 if already tracked, 403 at the tier cap. Tier: **PRO+**.
   */
  track(params: RhcWalletTrackerAddParams): Promise<RhcWalletTrackerWalletResponse> {
    return this._send("POST", buildUrl(this._baseUrl, "/rhc/wallet-tracker/watchlist"), params);
  }

  /**
   * Untrack a wallet, freeing one quota slot. 404 if it is not on your list.
   * Tier: **PRO+**.
   * @param address Tracked wallet EVM address.
   */
  untrack(address: string): Promise<RhcWalletTrackerRemovedResponse> {
    return this._send("DELETE", buildUrl(this._baseUrl, `/rhc/wallet-tracker/watchlist/${encodeURIComponent(address)}`));
  }

  /**
   * Relabel a tracked wallet. Pass `null` to clear the label — accepted here,
   * unlike on {@link track}. Tier: **PRO+**.
   * @param address Tracked wallet EVM address.
   * @param label New label (1–64 chars), or `null` to clear.
   */
  relabel(address: string, label: string | null): Promise<RhcWalletTrackerWalletResponse> {
    return this._send("PATCH", buildUrl(this._baseUrl, `/rhc/wallet-tracker/watchlist/${encodeURIComponent(address)}`), { label });
  }

  /**
   * Merged trade feed across every tracked wallet, each row tagged with its
   * watchlist label. The cursor is an opaque keyset matching the rest of the
   * RHC tree, not the Solana tracker's integer epoch. Tier: **PRO+**.
   */
  trackedTrades(params?: RhcWalletTrackerTradesParams): Promise<RhcWalletTrackerTradesResponse> {
    return this._request(
      buildUrl(this._baseUrl, "/rhc/wallet-tracker/trades", params as Record<string, string | number | undefined>),
    );
  }

  /**
   * Per-wallet buy/sell/volume rollup across your tracked wallets. Read from
   * `rhc_trades` directly rather than a per-subscriber capture log, so a
   * newly tracked wallet has full history immediately — something the Solana
   * tracker cannot do. Tier: **PRO+**.
   */
  trackedSummary(params?: RhcWalletTrackerSummaryParams): Promise<RhcWalletTrackerSummaryResponse> {
    return this._request(
      buildUrl(this._baseUrl, "/rhc/wallet-tracker/summary", params as Record<string, string | number | undefined>),
    );
  }
}

class StreamClient {
  constructor(
    private readonly _post: <T>(url: string, body?: unknown) => Promise<T>,
    private readonly _baseUrl: string,
  ) {}

  /**
   * Get your WebSocket streaming token. Returns `ws_url` for the Robinhood
   * Chain event stream. Tier: **PRO+**.
   *
   * Stream tokens **never expire** (since 2026-08-27): every call returns the
   * same token and nothing needs refreshing — `expires_at` / `next_refresh_at`
   * are always `null`. A token only stops working when the subscription lapses
   * or you pass `{ rotate: true }`, which replaces it (the previous value keeps
   * working for 60 s; the response then carries `rotated: true`). The server
   * never rotates on its own, and a `4001` close means "mint again", never a
   * timer. Authenticate the handshake with `Authorization: Bearer <token>`
   * (`?token=` still works and is masked in access logs); RHC channels ride
   * the same socket and token as Solana.
   *
   * @param opts.rotate Replace the current token instead of returning it.
   */
  getToken(opts?: { rotate?: boolean }): Promise<StreamToken> {
    return opts?.rotate
      ? this._post(buildUrl(this._baseUrl, "/stream/token"), { rotate: true })
      : this._post(buildUrl(this._baseUrl, "/stream/token"));
  }

  /**
   * Open a managed real-time WebSocket stream for Robinhood Chain. Handles the
   * token fetch on every (re)connect (stream tokens never expire, so there is
   * no refresh timer), auto-reconnect with backoff, heartbeat liveness, and
   * typed events. Subscribe to `rhc:kol_trades`, `rhc:dex_trades` (ULTRA+), and the
   * four rule-engine channels (`rhc:copytrade:signals`, `rhc:price_alert:events`,
   * `rhc:kol:coordination`, `rhc:kol:first_touches`). Listen on `"warning"` to
   * catch server `channels_rejected` frames instead of silence.
   *
   * @example
   * const stream = client.stream.connect();
   * stream.on("rhc:kol_trade", (t) => console.log(t));
   * stream.subscribe(["rhc:kol_trades"]);
   */
  connect(opts?: Omit<StreamClientOptions, "getToken">): RobinhoodStream {
    return new RobinhoodStream({ ...opts, getToken: () => this.getToken() });
  }
}

// ─── Main client ─────────────────────────────────────────────────────────────

/**
 * Robinhood Chain API client (chain id 4663).
 *
 * All 54 Robinhood Chain endpoints: EVM-native on-chain trading intelligence —
 * live KOL trades and coordination, token discovery & bundles, the DEX trade
 * tape, liquidity removals, tokenized equities, OHLC candles, deployer
 * reputation, smart-money wallets, and the four
 * push rule engines (copy-trade, price alerts, KOL coordination, first touches).
 * Authenticate with a MadeOnSol `msk_` key (same key, same base URL as the
 * Solana API — Robinhood Chain is bundled into every tier).
 *
 * Rule-engine quotas are **per chain** — RHC rules never consume your Solana
 * allowance.
 *
 * @example
 * ```ts
 * import { RobinhoodClient } from "robinhood-chain-sdk";
 *
 * const client = new RobinhoodClient({ apiKey: "msk_your_api_key_here" });
 *
 * const { trades } = await client.kol.feed({ limit: 10, action: "buy" });
 * const { tokens } = await client.kol.hotTokens({ window: "1h" });
 * const bundle = await client.tokens.bundle("0x1234…");
 *
 * // Push instead of poll: follow three wallets, 0.05 ETH per copy.
 * const { subscription } = await client.copyTrade.create({
 *   source_wallets: ["0xaaa…", "0xbbb…", "0xccc…"],
 *   sizing_mode: "fixed",
 *   sizing_amount: 0.05,
 *   delivery_mode: "websocket",
 * });
 * ```
 */
export class RobinhoodClient {
  /** KOL trade intelligence on Robinhood Chain — feed, leaderboard, hot tokens, per-wallet profile, coordination, first touches. */
  readonly kol: KolClient;
  /** Token intelligence — discovery, per-token snapshot, candles, KOL consensus, buyer quality, launch bundle, batch reads. */
  readonly tokens: TokensClient;
  /** Deployer reputation — leaderboard, profile, trajectory, launch history, best tokens, chain stats, alerts, recent graduations. */
  readonly deployerHunter: DeployerHunterClient;
  /** Copy-trade rule engine — follow wallets, get pushed a signal when they trade (PRO+). Quota is per chain. */
  readonly copyTrade: CopyTradeClient;
  /** Price-alert rule engine — MC dip/recovery alerts, event-driven off each trade (PRO+). Quota is per chain. */
  readonly priceAlerts: PriceAlertsClient;
  /** Wallet intelligence — 90-day ETH profile, FIFO PnL, open positions, per-wallet tape, and the per-chain watchlist (PRO+). */
  readonly wallet: WalletClient;
  /** Managed WebSocket streaming (rhc:kol_trades, rhc:dex_trades + the four rule-engine channels) — PRO+. */
  readonly stream: StreamClient;

  private readonly _apiKey: string;
  private readonly _baseUrl: string;
  private readonly _maxRetries: number;

  constructor(config: RobinhoodConfig) {
    if (!config || !config.apiKey || typeof config.apiKey !== "string") {
      console.error(
        "\n[robinhood-chain-sdk] Missing API key.\n" +
        "  → Get a key at https://madeonsol.com/pricing\n" +
        "  → Then: new RobinhoodClient({ apiKey: process.env.MADEONSOL_API_KEY })\n",
      );
      throw new Error(
        "RobinhoodClient: apiKey is required. Get a key at https://madeonsol.com/pricing",
      );
    }
    this._apiKey = config.apiKey;
    this._baseUrl = config.baseUrl ?? BASE_URL;
    this._maxRetries = config.maxRetries ?? 2;

    const boundGet = this._request.bind(this);
    const boundPost = ((url: string, body?: unknown) => this._requestWithBody("POST", url, body)) as <T>(url: string, body?: unknown) => Promise<T>;
    const boundSend = ((method: "POST" | "PATCH" | "DELETE", url: string, body?: unknown) =>
      this._requestWithBody(method, url, body)) as Sender;

    this.kol = new KolClient(boundGet, this._baseUrl, boundSend);
    this.tokens = new TokensClient(boundGet, this._baseUrl, boundPost);
    this.deployerHunter = new DeployerHunterClient(boundGet, this._baseUrl);
    this.copyTrade = new CopyTradeClient(boundGet, this._baseUrl, boundSend);
    this.priceAlerts = new PriceAlertsClient(boundGet, this._baseUrl, boundSend);
    this.wallet = new WalletClient(boundGet, this._baseUrl, boundSend);
    this.stream = new StreamClient(boundPost, this._baseUrl);
  }

  /**
   * Robinhood Chain DEX trade tape — every Uniswap v2/v3/v4 swap on chain 4663,
   * each row carrying the effective trading account (tx.from, or the ERC-4337
   * userOp sender when bundled), gas/ordering for MEV analysis, and
   * KOL/deployer flags. Cursor via `next_before`. Tier: **PRO+**.
   * @param params Optional: limit, token (0x), dex, action, min_eth, before cursor.
   */
  trades(params?: RhcTradesParams): Promise<RhcTradesResponse> {
    return this._request(buildUrl(this._baseUrl, "/rhc/trades", params as Record<string, string | number | undefined>));
  }

  /**
   * Liquidity REMOVALS feed — the rug signal. Uniswap v2/v3 `Burn` and v4
   * `ModifyLiquidity` with a negative delta on tracked pools, from our own
   * node's log subscription. **Removals only** — adds are not persisted, so an
   * empty page means "no removals seen", never "no liquidity activity" (the
   * `coverage` block says so). Amounts are raw uint256 STRINGS; v4 rows carry
   * `liquidity` only. `provider_is_token_deployer` is the classic rug tell.
   * Cursor via `next_before`. Data since 2026-08-05. Tier: **PRO+**.
   * @param params Optional: limit, token, pool (address or v4 poolId), provider, dex, before cursor.
   */
  lpEvents(params?: RhcLpEventsParams): Promise<RhcLpEventsResponse> {
    return this._request(buildUrl(this._baseUrl, "/rhc/lp-events", params as Record<string, string | number | undefined>));
  }

  /**
   * Smart-money wallet ranking on Robinhood Chain — trader wallets ranked by
   * realized on-chain performance (net ETH, win rate, memecoin share), with
   * bot-fleet flagging and KOL-identity mapping. Tier: **PRO+**.
   * @param params Optional filters; see RhcAlphaWalletsParams.
   */
  alphaWallets(params?: RhcAlphaWalletsParams): Promise<RhcAlphaWalletsResponse> {
    return this._request(buildUrl(this._baseUrl, "/rhc/alpha-wallets", params as Record<string, string | number | undefined>));
  }

  private _headers(): Record<string, string> {
    return {
      Authorization: `Bearer ${this._apiKey}`,
      Accept: "application/json",
      "User-Agent": `robinhood-chain-sdk/${VERSION}`,
    };
  }

  private async _request<T>(url: string): Promise<T> {
    return this._send<T>("GET", url);
  }

  private async _requestWithBody<T>(method: string, url: string, body?: unknown): Promise<T> {
    return this._send<T>(method, url, body);
  }

  private async _send<T>(method: string, url: string, body?: unknown): Promise<T> {
    // A lost response does not mean the server rejected a mutation. Until an
    // endpoint has an end-to-end idempotency contract, never replay non-GETs
    // (including token rotation and POST-based batch reads).
    const maxRetries = method === "GET" ? this._maxRetries : 0;
    const init: RequestInit = {
      method,
      headers: body !== undefined
        ? { ...this._headers(), "Content-Type": "application/json" }
        : this._headers(),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    };

    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      let response: Response;
      try {
        response = await fetch(url, init);
      } catch (err) {
        // Only GETs may retry network failures; mutations surface them once.
        lastErr = err;
        if (attempt < maxRetries) {
          await sleep(this._backoffMs(attempt, null));
          continue;
        }
        throw new RobinhoodError(
          `Network request failed: ${err instanceof Error ? err.message : String(err)}`,
          0,
          null,
        );
      }

      // Retry rate-limits and transient server errors, honoring Retry-After / X-RateLimit-Reset.
      if ((response.status === 429 || response.status >= 500) && attempt < maxRetries) {
        await sleep(this._backoffMs(attempt, response));
        continue;
      }

      return this._handleResponse<T>(response);
    }
    // Unreachable in practice — the loop either returns or throws — but satisfies the type checker.
    throw new RobinhoodError(
      `Request failed after ${maxRetries + 1} attempts`,
      0,
      lastErr ?? null,
    );
  }

  /** Exponential backoff with jitter; prefers a server-provided retry hint when present. */
  private _backoffMs(attempt: number, response: Response | null): number {
    if (response) {
      const retryAfter = response.headers.get("retry-after");
      if (retryAfter) {
        const secs = Number(retryAfter);
        if (Number.isFinite(secs) && secs >= 0) return Math.min(secs * 1000, 30_000);
      }
      const reset = response.headers.get("x-ratelimit-reset");
      if (reset) {
        const resetMs = Number(reset) - Date.now();
        if (Number.isFinite(resetMs) && resetMs > 0) return Math.min(resetMs, 30_000);
      }
    }
    const base = Math.min(500 * 2 ** attempt, 8_000);
    return base / 2 + Math.floor((base / 2) * Math.random());
  }

  private async _handleResponse<T>(response: Response): Promise<T> {
    let responseBody: unknown;
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      responseBody = await response.json();
    } else {
      responseBody = await response.text();
    }

    if (!response.ok) {
      const body =
        typeof responseBody === "object" && responseBody !== null
          ? (responseBody as Record<string, unknown>)
          : null;
      const errField = body && typeof body.error === "string" ? body.error : null;
      const msgField = body && typeof body.message === "string" ? body.message : null;
      const message = errField ?? msgField ?? `Request failed with status ${response.status}`;
      throw new RobinhoodError(message, response.status, responseBody);
    }

    return responseBody as T;
  }
}

// Convenience alias.
export type { RobinhoodConfig as Config };
