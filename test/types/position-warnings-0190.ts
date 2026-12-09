// Type-level fixtures for the position:warnings stream frames (0.19.0).
// Compiled by `npm test` (tsc -p test/types).
import type {
  PositionWarningType, PositionWarningsFilters, PositionWarningKolSellSolanaDetail,
  PositionWarningUnlockSolanaDetail, PositionWarningUnlockRhcDetail,
  PositionWarningLiquidityRemovedDetail, PositionWarningEvent, PositionStatusEvent,
} from "robinhood-chain-sdk";

// ── position:warnings (WS, PRO+, both chains) ──
export const pwFilters: PositionWarningsFilters = { mints: ["M"], addresses: ["0xabc"] };
export const pwWarning = {
  id: "pw1:token:bundle_exit:1", type: "bundle_exit", chain: "solana", token: "M", severity: "high", observed_at: "t",
  source: { channel: "token:bundles", event: "token:bundle_exit", id: "1" },
  detail: { cluster_id: 7, threshold_pct: 90, sold_fraction: 0.92, wallet_count: 5 },
} satisfies PositionWarningEvent;
export const pwKolSellRhc = {
  id: "pw1:rhc:kol_trade:9", type: "kol_sell", chain: "robinhood", token: "0xabc", severity: "medium", observed_at: null,
  source: { channel: "rhc:kol_trades", event: "rhc:kol_trade", id: "9" },
  detail: { wallet: "0xw", eth_amount: 0.1, tx_hash: "0xh", log_index: 3 },
} satisfies PositionWarningEvent;
// NOT YET EMITTED kinds are typed ahead of activation.
export const pwDevSell: PositionWarningEvent = {
  id: "pw1:dev:activity:2", type: "dev_sell", chain: "solana", token: "M", severity: "medium", observed_at: "t",
  source: { channel: "dev:activity", event: "dev:sell", id: "2" },
  detail: { deployer_wallet: "D", signature: "S", slot: 1, token_amount_raw: "1000", token_decimals: 6, token_amount: 0.001, quote_amount: null, quote_mint: null, venue: null, supply_pct: null },
};
export const pwLiq: PositionWarningLiquidityRemovedDetail = { dex: "pumpswap", pool: "P", provider: null, share_removed: 0.5, share_basis: "reserves", signature: "S", slot: 1 };
export const pwType: PositionWarningType = "unlock_available";
export const pwDetails: [PositionWarningKolSellSolanaDetail, PositionWarningUnlockSolanaDetail, PositionWarningUnlockRhcDetail] = [
  { wallet: "W", kol_name: null, sol_amount: 1, tx_signature: "S" },
  { lock_account: "L", program: "streamflow", unlock_at: "t", amount_raw: "1", locked_amount_raw: null, decimals: 6 },
  { lock_id: "1", family: "pinklock", unlock_at: "t", amount_raw: "1", subject: null },
];
export const pwStatus = {
  version: 1, watching: { mints: 1, addresses: 1 }, cap_per_connection: 25,
  sources: [{ event: "token:bundle_exit", type: "bundle_exit", chain: "solana", source_channel: "token:bundles", delivered: true, last_source_event_at: null, replay: "not_in_v1", durable_history: null }],
  gap_note: "live only",
} satisfies PositionStatusEvent;
