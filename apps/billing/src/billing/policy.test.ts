import assert from "node:assert/strict";
import test from "node:test";

import { Timestamp } from "firebase-admin/firestore";
import type Stripe from "stripe";

import type { EntitlementPeriodDocument } from "../entitlement/types.ts";

import { type BillingConfigDocument, findPlanByTier, resolveInvoiceGrant, revokeUnusedQuota } from "./policy.ts";

const plan = (priceId: null | string, overage: null | string, tokensPerPeriod: number) => ({
  description: "",
  multiplier: 1,
  order: 0,
  overageMeteredPriceId: overage,
  priceId,
  title: "",
  tokensPerPeriod,
});
const CONFIG: BillingConfigDocument = {
  plans: {
    free: plan(null, null, 200_000),
    tier10: plan("price_tier10", "price_tier10_overage", 1_000_000),
    tier30: plan("price_tier30", "price_tier30_overage", 5_000_000),
  },
};
const PERIOD = { end: 1_798_000_000, start: 1_795_400_000 };

function invoice(overrides: Record<string, unknown> = {}): Stripe.Invoice {
  return {
    billing_reason: "subscription_create",
    id: "in_1",
    lines: { data: [line("price_tier10_overage", { end: 1, start: 0 }), line("price_tier10")] },
    parent: { subscription_details: { subscription: "sub_1" } },
    ...overrides,
  } as unknown as Stripe.Invoice;
}

function line(price: string, period = PERIOD) {
  return { period, pricing: { price_details: { price } } };
}

test("resolveInvoiceGrant grants the tier of the flat price line over that line's Stripe period", () => {
  assert.deepEqual(resolveInvoiceGrant(invoice(), CONFIG), {
    invoiceId: "in_1",
    periodEnd: new Date(PERIOD.end * 1000),
    periodStart: new Date(PERIOD.start * 1000),
    plan: { plan: CONFIG.plans.tier10, quotaTokens: 1_000_000, tier: "tier10" },
    subscriptionId: "sub_1",
  });
  assert.equal("ignored" in resolveInvoiceGrant(invoice({ billing_reason: "subscription_cycle" }), CONFIG), false);
});

test("resolveInvoiceGrant takes the new period of a renewal after a plan switch", () => {
  const { end, start } = PERIOD;
  const proration = (parent: string, price: string, period: object) => ({
    ...line(price, period as typeof PERIOD),
    parent: { [parent]: { proration: true } },
  });
  const data = [
    // The credit for the rest of a yearly plan ends after the new month.
    proration("subscription_item_details", "price_tier10", { end: end + 9_000_000, start: start - 1000 }),
    proration("invoice_item_details", "price_tier10", { end: end + 9_000_000, start: start - 1000 }),
    line("price_tier10", { end: start, start: start - 1000 }),
    line("price_tier30"),
  ];
  const grant = resolveInvoiceGrant(invoice({ billing_reason: "subscription_cycle", lines: { data } }), CONFIG);

  assert.ok(!("ignored" in grant));
  assert.equal(grant.plan.tier, "tier30");
  assert.equal(grant.periodEnd.getTime(), end * 1000);
});

test("resolveInvoiceGrant ignores proration, non-subscription and unpriced invoices", () => {
  assert.deepEqual(resolveInvoiceGrant(invoice({ billing_reason: "subscription_update" }), CONFIG), {
    ignored: "billing_reason subscription_update does not grant quota",
  });
  assert.deepEqual(resolveInvoiceGrant(invoice({ parent: null }), CONFIG), {
    ignored: "invoice is not a subscription invoice",
  });
  assert.deepEqual(resolveInvoiceGrant(invoice({ lines: { data: [line("price_unknown")] } }), CONFIG), {
    ignored: "no invoice line matches a billing/config plan",
    unpriced: true,
  });
});

test("findPlanByTier rejects a plan without a positive integer quota", () => {
  assert.equal(findPlanByTier(CONFIG, "free")?.quotaTokens, 200_000);
  assert.equal(findPlanByTier({ plans: { free: plan(null, null, 0) } }, "free"), null);
  assert.equal(findPlanByTier(undefined, "free"), null);
});

test("revokeUnusedQuota keeps used tokens, revokes the rest and ends the period now", () => {
  const period = {
    periodEnd: Timestamp.fromDate(new Date("2027-01-09T00:00:00Z")),
    periodStart: Timestamp.fromDate(new Date("2026-12-09T00:00:00Z")),
    quotaTokens: 5_000_000,
    usedTokens: 1_234_567,
  } as EntitlementPeriodDocument;
  const now = new Date("2026-12-10T00:00:00Z");
  const update = revokeUnusedQuota(period, "refund", now);

  assert.equal(update.quotaTokens, 1_234_567);
  assert.equal(update.revokedTokens, 3_765_433);
  assert.equal(update.revokedReason, "refund");
  assert.equal(update.periodEnd?.toMillis(), now.getTime());
  // A period that already ended keeps its end; overuse never yields negative revoked tokens.
  const late = revokeUnusedQuota(
    { ...period, usedTokens: 6_000_000 },
    "subscription_deleted",
    new Date("2027-02-01T00:00:00Z"),
  );

  assert.equal(late.periodEnd?.toMillis(), period.periodEnd.toMillis());
  assert.equal(late.revokedTokens, 0);
});
