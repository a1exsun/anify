// Billing policy. Every grant/revoke/metering rule lives here; docs/stripe-billing.md describes them.
//
// 1. Tier -> tokens comes only from `billing/config.plans[tier].tokensPerPeriod`. `multiplier` is
//    descriptive; the operator bakes it into tokensPerPeriod, code never multiplies.
// 2. Each paid subscription invoice (first + renewals) grants one period spanning the Stripe
//    billing period; quota resets each cycle, no rollover, redemption-code periods are untouched.
// 3. Full refunds revoke unused quota. Partial refunds are recorded for manual review only.
//    Used tokens are never clawed back.
// 4. customer.subscription.deleted revokes the unused quota of the current Stripe period;
//    cancel_at_period_end needs nothing because the period has already ended when it fires.
// 5. Only first and renewal invoices grant; proration/plan-switch invoices grant nothing.
// 6. Free tier: one period of the free plan's tokensPerPeriod, granted once per uid when its
//    token wallet is first created.
// 7. Overage is not metered yet: there is no consumption pipeline to hook into.

import { Timestamp } from "firebase-admin/firestore";
import type Stripe from "stripe";

import type { EntitlementPeriodDocument, EntitlementRevokeReason } from "../entitlement/types.ts";

export const FREE_TIER = "free";
export const FREE_TIER_PERIOD_ID = "free_signup";

export const GRANTING_BILLING_REASONS: ReadonlySet<Stripe.Invoice.BillingReason> = new Set([
  "subscription_create",
  "subscription_cycle",
]);

/** `billing/config`, written by operators only; clients read it to render plans. Keyed by tier. */
export interface BillingConfigDocument {
  plans: Record<string, BillingPlan>;
}

export interface BillingPlan {
  description: string;
  /** Descriptive quota multiplier (1x/5x/20x); not used in any calculation. */
  multiplier: number;
  order: number;
  /** Stripe metered price (backed by a billing meter) billed for overage; null until created. */
  overageMeteredPriceId: null | string;
  /** Monthly Stripe price; null for the free tier, which never goes through Checkout. */
  priceId: null | string;
  /** Earlier monthly prices of this tier. Existing subscriptions renew at them; new ones cannot buy them. */
  previousPriceIds?: string[];
  title: string;
  tokensPerPeriod: number;
}

export type InvoiceGrant =
  | { ignored: string; unpriced?: true }
  | { invoiceId: string; periodEnd: Date; periodStart: Date; plan: ResolvedPlan; subscriptionId: string };

export interface ResolvedPlan {
  plan: BillingPlan;
  quotaTokens: number;
  tier: string;
}

export function findPlanByPriceId(config: BillingConfigDocument | undefined, priceId: string): null | ResolvedPlan {
  const entry = Object.entries(config?.plans ?? {}).find(
    ([, plan]) => plan.priceId === priceId || plan.previousPriceIds?.includes(priceId),
  );

  return entry ? resolvePlan(entry[0], entry[1]) : null;
}

export function findPlanByTier(config: BillingConfigDocument | undefined, tier: string): null | ResolvedPlan {
  const plan = config?.plans?.[tier];

  return plan ? resolvePlan(tier, plan) : null;
}

/** Decides whether a paid invoice grants a period, for which tier, over which Stripe billing window. */
export function resolveInvoiceGrant(invoice: Stripe.Invoice, config: BillingConfigDocument | undefined): InvoiceGrant {
  if (!invoice.billing_reason || !GRANTING_BILLING_REASONS.has(invoice.billing_reason)) {
    return { ignored: `billing_reason ${invoice.billing_reason ?? "none"} does not grant quota` };
  }

  const subscription = invoice.parent?.subscription_details?.subscription;

  if (!invoice.id || !subscription) {
    return { ignored: "invoice is not a subscription invoice" };
  }

  // The flat tier price line decides the plan; the metered overage line (if any) matches no plan.priceId.
  // After a plan switch, the prorations of the old period come first, so the line that ends last is the new period.
  // shortcut: an event holds only the first lines of a long invoice. One with too many prorations fails like an unknown price;
  // list its lines through the API if that ever happens.
  const match = invoice.lines.data
    .filter((line) => !isProration(line))
    .map((line) => ({ line, plan: findPlanByPriceId(config, linePriceId(line) ?? "") }))
    .filter((candidate) => candidate.plan !== null)
    .sort((left, right) => right.line.period.end - left.line.period.end)[0];

  if (!match?.plan) {
    return { ignored: "no invoice line matches a billing/config plan", unpriced: true };
  }

  return {
    invoiceId: invoice.id,
    periodEnd: new Date(match.line.period.end * 1000),
    periodStart: new Date(match.line.period.start * 1000),
    plan: match.plan,
    subscriptionId: typeof subscription === "string" ? subscription : subscription.id,
  };
}

/** Ends the period now and shrinks its quota to what was already used. */
export function revokeUnusedQuota(
  period: EntitlementPeriodDocument,
  reason: EntitlementRevokeReason,
  now: Date,
): Partial<EntitlementPeriodDocument> {
  const start = period.periodStart.toMillis();
  const end = Math.max(start, Math.min(period.periodEnd.toMillis(), now.getTime()));
  const nowTs = Timestamp.fromDate(now);

  return {
    periodEnd: Timestamp.fromMillis(end),
    quotaTokens: period.usedTokens,
    revokedAt: nowTs,
    revokedReason: reason,
    revokedTokens: Math.max(0, period.quotaTokens - period.usedTokens),
    updatedAt: nowTs,
  };
}

function isProration(line: Stripe.InvoiceLineItem): boolean {
  return Boolean(line.parent?.subscription_item_details?.proration ?? line.parent?.invoice_item_details?.proration);
}

function linePriceId(line: Stripe.InvoiceLineItem): null | string {
  const price = line.pricing?.price_details?.price;

  return typeof price === "string" ? price : (price?.id ?? null);
}

function resolvePlan(tier: string, plan: BillingPlan): null | ResolvedPlan {
  const quotaTokens = plan.tokensPerPeriod;

  return Number.isInteger(quotaTokens) && quotaTokens > 0 ? { plan, quotaTokens, tier } : null;
}
