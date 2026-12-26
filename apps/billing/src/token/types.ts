// Shared TypeScript types for token wallets and usage events.

import type { Timestamp } from "firebase-admin/firestore";

import type { EntitlementSummary } from "../entitlement/types.ts";

/** Firestore Timestamp alias used in wallet/event types. */
export type FirestoreTimestamp = Timestamp;

/**
 * Token usage event stored when tokens are consumed or credited.
 */
export interface TokenUsageEvent {
  costUsd: number;
  createdAt: FirestoreTimestamp;
  direction: "credit" | "debit";
  id: string;
  inputTokens: number;
  /** Optional metadata captured with the event. */
  meta?: Record<string, unknown>;
  model: string;
  outputTokens: number;
  totalTokens: number;
  userId: string;
}

export interface TokenUsageSummary extends TokenWallet {
  entitlement: EntitlementSummary;
}

/**
 * Representation of a user's token wallet stored in Firestore.
 */
export interface TokenWallet {
  createdAt: FirestoreTimestamp;
  /** Hard USD limit used by the internal AI spend guard. */
  hardLimitUsd: null | number;
  /** Lifetime total of used tokens. */
  lifetimeUsedTokens: number;
  /** Lifetime total of estimated USD usage. */
  lifetimeUsedUsd: number;
  /** Soft USD limit (optional) for warning thresholds. */
  softLimitUsd: null | number;
  /** Durable top-up balance; monthly-card quota lives in entitlement periods. */
  topupBalanceTokens: number;
  updatedAt: FirestoreTimestamp;
  /** Firebase UID of the user. */
  userId: string;
}
