// Applies verified Stripe webhook events to entitlement periods and token wallets.
// Each Stripe event id is recorded in `stripeWebhookEvents` in the same transaction as its
// effects, so a replayed or retried event is a no-op.

import { type DocumentReference, Timestamp, type Transaction } from "firebase-admin/firestore";
import type Stripe from "stripe";

import { addMonthlyCardDuration } from "../entitlement/service.ts";
import type { EntitlementPeriodDocument, EntitlementRevokeReason } from "../entitlement/types.ts";
import { db } from "../firebaseAdmin.ts";

import {
  type BillingConfigDocument,
  findPlanByPriceId,
  findPlanByTier,
  FREE_TIER,
  FREE_TIER_PERIOD_ID,
  resolveInvoiceGrant,
  revokeUnusedQuota,
} from "./policy.ts";

const BILLING_CONFIG_DOC = "billing/config";
const STRIPE_CUSTOMERS_COLLECTION = "customers";
const deletedSubscriptions = db.collection("stripeDeletedSubscriptions");
const STRIPE_EVENTS_COLLECTION = "stripeWebhookEvents";

export interface StripeEventOutcome {
  action: "granted" | "ignored" | "manual_review" | "revoked";
  chargeId?: string;
  detail: string;
  periodIds: string[];
  userId: null | string;
}

export interface StripeEventResult {
  duplicate: boolean;
  outcome: StripeEventOutcome;
}

/**
 * @param refundedInvoiceIds for `charge.refunded`: the paid invoices of the refunded charge,
 * resolved through the Stripe API by the caller (no network calls inside the transaction).
 */
export async function applyStripeEvent(
  event: Stripe.Event,
  refundedInvoiceIds: string[] = [],
  now: Date = new Date(),
): Promise<StripeEventResult> {
  const eventRef = db.collection(STRIPE_EVENTS_COLLECTION).doc(event.id);

  return await db.runTransaction(async (tx) => {
    const recorded = await tx.get(eventRef);

    if (recorded.exists) {
      return { duplicate: true, outcome: recorded.get("outcome") as StripeEventOutcome };
    }

    const outcome = await applyInTransaction(tx, event, refundedInvoiceIds, now);

    tx.create(eventRef, {
      livemode: event.livemode,
      outcome,
      processedAt: Timestamp.fromDate(now),
      stripeCreatedAt: Timestamp.fromMillis(event.created * 1000),
      type: event.type,
    });

    return { duplicate: false, outcome };
  });
}

/** Grants the free tier's base quota once per uid; safe to call repeatedly. */
export async function grantFreeTier(userId: string, now: Date = new Date()): Promise<boolean> {
  const periodRef = userPeriodRef(userId, FREE_TIER_PERIOD_ID);

  return await db.runTransaction(async (tx) => {
    const [configSnap, periodSnap] = await Promise.all([tx.get(db.doc(BILLING_CONFIG_DOC)), tx.get(periodRef)]);
    const free = findPlanByTier(configSnap.data() as BillingConfigDocument | undefined, FREE_TIER);

    if (periodSnap.exists) {
      return false;
    }

    if (!free) {
      throw new Error("billing/config has no valid free plan.");
    }

    const nowTs = Timestamp.fromDate(now);

    tx.create(periodRef, {
      createdAt: nowTs,
      periodEnd: Timestamp.fromDate(addMonthlyCardDuration(now)),
      periodStart: nowTs,
      quotaTokens: free.quotaTokens,
      source: "free_tier",
      tier: FREE_TIER,
      updatedAt: nowTs,
      usedTokens: 0,
      userId,
    } satisfies EntitlementPeriodDocument);

    return true;
  });
}

/** Skip the external invoice lookup on replay. The transaction still checks concurrent deliveries. */
export async function hasProcessedStripeEvent(eventId: string): Promise<boolean> {
  return (await db.collection(STRIPE_EVENTS_COLLECTION).doc(eventId).get()).exists;
}

export function stripePeriodId(invoiceId: string): string {
  return `stripe_${invoiceId}`;
}

async function applyInTransaction(
  tx: Transaction,
  event: Stripe.Event,
  refundedInvoiceIds: string[],
  now: Date,
): Promise<StripeEventOutcome> {
  if (event.type === "charge.refunded") {
    const charge = event.data.object;

    // Stripe sets refunded only when the cumulative refund covers the whole charge.
    if (!charge.refunded) {
      return {
        action: "manual_review",
        chargeId: charge.id,
        detail: "partial refund requires manual review",
        periodIds: [],
        userId: null,
      };
    }

    return await revokeRefundedInvoices(tx, charge, refundedInvoiceIds, now);
  }

  if (event.type === "customer.subscription.deleted") {
    return await revokeDeletedSubscription(tx, event.data.object, now);
  }

  if (event.type === "invoice.paid") {
    return await grantPaidInvoice(tx, event.data.object, now);
  }

  return ignored(null, `unhandled event type ${event.type}`);
}

/** The extension links a customer before checkout, so one without a user bought another product of the Stripe account. */
async function findUserId(tx: Transaction, customer: null | string | { id: string }): Promise<null | string> {
  const customerId = typeof customer === "string" ? customer : customer?.id;

  if (!customerId) {
    return null;
  }

  const snapshot = await tx.get(
    db.collection(STRIPE_CUSTOMERS_COLLECTION).where("stripeId", "==", customerId).limit(1),
  );

  return snapshot.docs[0]?.id ?? null;
}

async function grantPaidInvoice(tx: Transaction, invoice: Stripe.Invoice, now: Date): Promise<StripeEventOutcome> {
  const configSnap = await tx.get(db.doc(BILLING_CONFIG_DOC));
  const grant = resolveInvoiceGrant(invoice, configSnap.data() as BillingConfigDocument | undefined);

  if ("ignored" in grant && !grant.unpriced) {
    return ignored(null, grant.ignored);
  }

  const userId = await findUserId(tx, invoice.customer);

  // Throw where a customer has paid but cannot get the quota yet. Stripe retries for days, so a repair in time is enough.
  if ("ignored" in grant) {
    if (!userId) {
      return ignored(null, "invoice of another product");
    }

    throw new Error(`Invoice ${invoice.id} is paid, but no plan in billing/config has its price and a valid quota.`);
  }

  if (!userId) {
    throw new Error(`Invoice ${grant.invoiceId} is paid, but no Firebase user is linked to its customer.`);
  }

  const periodRef = userPeriodRef(userId, stripePeriodId(grant.invoiceId));

  if ((await tx.get(periodRef)).exists) {
    // Either already granted, or a refund arrived first and left a revoked tombstone.
    return ignored(userId, `period ${periodRef.id} already exists`);
  }

  if ((await tx.get(deletedSubscriptions.doc(grant.subscriptionId))).exists) {
    return {
      action: "manual_review",
      detail: `invoice ${grant.invoiceId} was paid after subscription ${grant.subscriptionId} was deleted`,
      periodIds: [],
      userId,
    };
  }

  const { quotaTokens, tier } = grant.plan;
  const nowTs = Timestamp.fromDate(now);

  tx.create(periodRef, {
    createdAt: nowTs,
    periodEnd: Timestamp.fromDate(grant.periodEnd),
    periodStart: Timestamp.fromDate(grant.periodStart),
    quotaTokens,
    source: "stripe_invoice",
    stripeInvoiceId: grant.invoiceId,
    stripeSubscriptionId: grant.subscriptionId,
    tier,
    updatedAt: nowTs,
    usedTokens: 0,
    userId,
  } satisfies EntitlementPeriodDocument);

  return { action: "granted", detail: `granted ${quotaTokens} tokens (${tier})`, periodIds: [periodRef.id], userId };
}

function ignored(userId: null | string, detail: string): StripeEventOutcome {
  return { action: "ignored", detail, periodIds: [], userId };
}

async function revokeDeletedSubscription(
  tx: Transaction,
  subscription: Stripe.Subscription,
  now: Date,
): Promise<StripeEventOutcome> {
  const userId = await findUserId(tx, subscription.customer);

  if (!userId) {
    const config = (await tx.get(db.doc(BILLING_CONFIG_DOC))).data() as BillingConfigDocument | undefined;

    if (subscription.items.data.some((item) => findPlanByPriceId(config, item.price.id))) {
      throw new Error(`Subscription ${subscription.id} has a plan, but no Firebase user is linked to its customer.`);
    }

    return ignored(null, `subscription ${subscription.id} is of another product`);
  }

  const activePeriods = await tx.get(userPeriodsCollection(userId).where("periodEnd", ">", Timestamp.fromDate(now)));
  const targets = activePeriods.docs
    .filter((doc) => doc.get("stripeSubscriptionId") === subscription.id && !doc.get("revokedAt"))
    .map((doc) => ({ data: doc.data() as EntitlementPeriodDocument, ref: doc.ref }));

  // Persist the terminal state even when the first invoice has not arrived yet.
  tx.set(deletedSubscriptions.doc(subscription.id), { userId });

  if (targets.length === 0) {
    return ignored(userId, `subscription ${subscription.id} has no active period`);
  }

  return writeRevocations(tx, userId, targets, "subscription_deleted", now);
}

async function revokeRefundedInvoices(
  tx: Transaction,
  charge: Stripe.Charge,
  invoiceIds: string[],
  now: Date,
): Promise<StripeEventOutcome> {
  if (invoiceIds.length === 0) {
    return ignored(null, `charge ${charge.id} is not an invoice payment`);
  }

  const userId = await findUserId(tx, charge.customer);

  if (!userId) {
    // The charge does not say what was bought. A person can tell another product from a missing link.
    return {
      action: "manual_review",
      chargeId: charge.id,
      detail: "refunded customer is not linked to a Firebase user",
      periodIds: [],
      userId: null,
    };
  }

  // Several payments of one charge can name the same invoice, and a document can be created only once.
  const refs = [...new Set(invoiceIds)].map((invoiceId) => userPeriodRef(userId, stripePeriodId(invoiceId)));
  const snaps = await Promise.all(refs.map(async (ref) => await tx.get(ref)));
  const targets = snaps
    .filter((snap) => snap.exists && !snap.get("revokedAt"))
    .map((snap) => ({ data: snap.data() as EntitlementPeriodDocument, ref: snap.ref }));
  const missing = snaps.filter((snap) => !snap.exists);
  const outcome =
    targets.length > 0 ?
      writeRevocations(tx, userId, targets, "refund", now)
    : { action: "revoked" as const, detail: "no granted period to revoke", periodIds: [], userId };
  const nowTs = Timestamp.fromDate(now);

  // Refund seen before (or without) its invoice.paid grant: leave a revoked tombstone so a late grant is skipped.
  for (const snap of missing) {
    tx.create(snap.ref, {
      createdAt: nowTs,
      periodEnd: nowTs,
      periodStart: nowTs,
      quotaTokens: 0,
      revokedAt: nowTs,
      revokedReason: "refund",
      revokedTokens: 0,
      source: "stripe_invoice",
      stripeInvoiceId: snap.id.replace(/^stripe_/u, ""),
      updatedAt: nowTs,
      usedTokens: 0,
      userId,
    } satisfies EntitlementPeriodDocument);
  }

  return { ...outcome, periodIds: [...outcome.periodIds, ...missing.map((snap) => snap.id)] };
}

function userPeriodRef(userId: string, periodId: string): DocumentReference {
  return userPeriodsCollection(userId).doc(periodId);
}

function userPeriodsCollection(userId: string) {
  return db.collection("users").doc(userId).collection("entitlementPeriods");
}

function writeRevocations(
  tx: Transaction,
  userId: string,
  targets: Array<{ data: EntitlementPeriodDocument; ref: DocumentReference }>,
  reason: EntitlementRevokeReason,
  now: Date,
): StripeEventOutcome {
  let revokedTokens = 0;

  for (const target of targets) {
    const update = revokeUnusedQuota(target.data, reason, now);

    revokedTokens += update.revokedTokens ?? 0;
    tx.update(target.ref, update);
  }

  return {
    action: "revoked",
    detail: `revoked ${revokedTokens} unused tokens (${reason})`,
    periodIds: targets.map((target) => target.ref.id),
    userId,
  };
}
