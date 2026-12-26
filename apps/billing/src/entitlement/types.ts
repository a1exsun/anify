import type { Timestamp } from "firebase-admin/firestore";

export interface EntitlementHttpErrorShape {
  code: RedemptionErrorCode;
  message: string;
  status: number;
}
export interface EntitlementPeriodDocument {
  createdAt: FirestoreTimestamp;
  periodEnd: FirestoreTimestamp;
  periodStart: FirestoreTimestamp;
  quotaTokens: number;
  /** Set when unused quota was clawed back (refund or cancellation). */
  revokedAt?: FirestoreTimestamp;
  revokedReason?: EntitlementRevokeReason;
  revokedTokens?: number;
  source: EntitlementSource;
  /** Redemption code hash; set when source is "redemption_code". */
  sourceCodeId?: string;
  /** Stripe invoice that paid for this period; set when source is "stripe_invoice". */
  stripeInvoiceId?: string;
  stripeSubscriptionId?: string;
  /** billing/config tier that granted this period (free and Stripe periods). */
  tier?: string;
  updatedAt: FirestoreTimestamp;
  usedTokens: number;
  userId: string;
}
export interface EntitlementPeriodSummary {
  periodEnd: string;
  periodId: string;
  periodStart: string;
  quotaTokens: number;
  remainingTokens: number;
  source: EntitlementSource;
  status: EntitlementStatus;
  usedTokens: number;
}
export type EntitlementRevokeReason = "refund" | "subscription_deleted";

export type EntitlementSource = "free_tier" | "redemption_code" | "stripe_invoice";

export type EntitlementStatus = "active" | "exhausted" | "expired" | "scheduled";

export interface EntitlementSummary {
  activePeriod: EntitlementPeriodSummary | null;
  monthlyQuotaTokens: number;
  monthlyRemainingTokens: number;
  monthlyUsedTokens: number;
  nextEntitlementStart: null | string;
  periods: EntitlementPeriodSummary[];
  topupRemainingTokens: number;
  userId: string;
}

export type FirestoreTimestamp = Timestamp;

export interface RedemptionCodeDocument {
  createdAt?: FirestoreTimestamp;
  quotaTokens?: number;
  usedAt?: FirestoreTimestamp | null;
  usedBy?: null | string;
}

export type RedemptionErrorCode = "code-invalid" | "code-missing" | "code-used";

export interface RedemptionResult {
  codeId: string;
  entitlement: EntitlementSummary;
  period: EntitlementPeriodSummary;
}
