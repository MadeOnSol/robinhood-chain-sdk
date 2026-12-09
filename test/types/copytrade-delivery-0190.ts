// Type-level fixtures for copy-trade rule delivery_7d (server 2026-12-06, 0.19.0).
// Compiled by `npm test` (tsc -p test/types).
import type { RhcCopyTradeSubscription, RhcCopyTradeDelivery7d } from "robinhood-chain-sdk";

export const rhcDelivery7d: RhcCopyTradeDelivery7d = {
  window_days: 7, signals: 4, delivered: 1, not_delivered_ws_not_connected: 3, not_delivered_ws_not_subscribed: 0,
  not_delivered_other: 0, last_signal_at: "2026-12-06T10:00:00Z", last_delivered_at: null,
};
export const rhcRuleDelivery: Pick<RhcCopyTradeSubscription, "delivery_7d"> = { delivery_7d: rhcDelivery7d };
// null = the summary could not be read (unknown), not zero.
export const rhcRuleDeliveryUnknown: Pick<RhcCopyTradeSubscription, "delivery_7d"> = { delivery_7d: null };
