import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import Stripe from "stripe";

import { db } from "../firebaseAdmin.ts";

import { applyStripeEvent, grantFreeTier } from "./service.ts";
import { handleStripeWebhook } from "./stripe-webhook.ts";

const CONFIG = { apiKey: "rk_test_unused", webhookSecret: "whsec_test" };

function response() {
  const sent: { body?: unknown; status?: number } = {};

  return {
    res: {
      status: (code: number) => {
        sent.status = code;

        return { json: (body: unknown) => (sent.body = body) };
      },
    },
    sent,
  };
}

test("handleStripeWebhook accepts only POST", async () => {
  const { res, sent } = response();

  await handleStripeWebhook({ header: () => undefined, method: "GET", rawBody: Buffer.from("{}") }, res, CONFIG);

  assert.deepEqual(sent, { body: { error: "method-not-allowed" }, status: 405 });
});

test("handleStripeWebhook rejects an unsigned or wrongly signed event before touching Firestore", async () => {
  for (const signature of [undefined, "t=1,v1=deadbeef"]) {
    const { res, sent } = response();
    const header = (name: string) => (name === "stripe-signature" ? signature : undefined);

    await handleStripeWebhook({ header, method: "POST", rawBody: Buffer.from('{"id":"evt_1"}') }, res, CONFIG);

    assert.deepEqual(sent, { body: { error: "invalid-signature" }, status: 400 });
  }
});

async function fixture() {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? "", /^127\.0\.0\.1:/u, "start with node --run test");
  const uid = randomUUID();
  const customer = `cus_${uid}`;
  const periods = db.collection("users").doc(uid).collection("entitlementPeriods");
  const now = Math.floor(Date.now() / 1000);

  await db.doc("billing/config").set({
    plans: {
      free: { priceId: null, tokensPerPeriod: 10 },
      paid: { priceId: "price_test", tokensPerPeriod: 100 },
    },
  });
  await db.collection("customers").doc(uid).set({ stripeId: customer });

  async function deliver(type: string, object: object, key: string = randomUUID(), duplicate = false) {
    const id = `evt_${uid}${key}`;
    const payload = JSON.stringify({
      api_version: "2026-11-18.endive",
      created: now,
      data: { object: { customer, ...object } },
      id,
      livemode: false,
      type,
    });
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: CONFIG.webhookSecret });
    const { res, sent } = response();

    await handleStripeWebhook(
      {
        header: (name) => (name === "stripe-signature" ? signature : undefined),
        method: "POST",
        rawBody: Buffer.from(payload),
      },
      res,
      CONFIG,
    );
    assert.deepEqual(sent, { body: { duplicate, received: true }, status: 200 });

    return (await db.collection("stripeWebhookEvents").doc(id).get()).get("outcome.action") as string;
  }

  function invoice(subscription: string, id: string) {
    return {
      billing_reason: "subscription_cycle",
      id,
      lines: {
        data: [{ period: { end: now + 3600, start: now - 10 }, pricing: { price_details: { price: "price_test" } } }],
      },
      parent: { subscription_details: { subscription } },
    };
  }

  return { deliver, invoice, periods, uid };
}

test("signed deletion before payment prevents late grants only for that subscription", async () => {
  const { deliver, invoice, periods, uid } = await fixture();
  const sub = `sub_${uid}`;

  assert.equal(await deliver("customer.subscription.deleted", { id: sub }, "delete"), "ignored");
  await deliver("customer.subscription.deleted", { id: sub }, "delete", true);
  assert.equal(await deliver("invoice.paid", invoice(sub, "late")), "ignored");
  assert.equal((await periods.doc("stripe_late").get()).exists, false);
  assert.equal(await deliver("invoice.paid", invoice(`${sub}_new`, "new")), "granted");
  assert.equal((await periods.doc("stripe_new").get()).get("quotaTokens"), 100);
});

test("signed retries, scheduled cancellation and deletion preserve unrelated grants", async () => {
  const { deliver, invoice, periods, uid } = await fixture();
  const sub = `sub_${uid}`;
  const paid = invoice(sub, "paid");

  await grantFreeTier(uid);
  assert.equal(await deliver("invoice.paid", paid, "pay"), "granted");
  await deliver("invoice.paid", paid, "pay", true);
  assert.equal(await deliver("invoice.paid", paid), "ignored");
  await deliver("invoice.paid", invoice(`${sub}_other`, "other"));
  await deliver("customer.subscription.updated", { cancel_at_period_end: true, id: sub });
  const ref = periods.doc("stripe_paid");

  assert.equal((await ref.get()).get("quotaTokens"), 100);
  await ref.update({ usedTokens: 15 });
  assert.equal(await deliver("customer.subscription.deleted", { id: sub }), "revoked");
  assert.equal(await deliver("customer.subscription.deleted", { id: sub }), "ignored");
  assert.equal((await ref.get()).get("quotaTokens"), 15);
  assert.equal((await periods.doc("free_signup").get()).get("quotaTokens"), 10);
  assert.equal((await periods.doc("stripe_other").get()).get("quotaTokens"), 100);
  assert.equal(await deliver("invoice.paid", invoice(sub, "later")), "ignored");
});

function refund(uid: string, amountRefunded: number) {
  return {
    amount: 1000,
    amount_refunded: amountRefunded,
    currency: "usd",
    customer: `cus_${uid}`,
    id: `ch_${uid}`,
    refunded: amountRefunded === 1000,
  };
}

function refundEvent(uid: string, amountRefunded: number) {
  return {
    created: Math.floor(Date.now() / 1000),
    data: { object: refund(uid, amountRefunded) },
    id: `evt_${randomUUID()}`,
    livemode: false,
    type: "charge.refunded",
  } as Stripe.ChargeRefundedEvent;
}

test("signed partial refund before invoice queues review once without blocking payment", async () => {
  const { deliver, invoice, periods, uid } = await fixture();
  const partial = refund(uid, 200);

  assert.equal(await deliver("charge.refunded", partial, "partial"), "manual_review");
  await deliver("charge.refunded", partial, "partial", true);
  const record = await db.collection("stripeWebhookEvents").doc(`evt_${uid}partial`).get();

  assert.equal(record.get("outcome.chargeId"), partial.id);
  assert.equal((await periods.get()).empty, true);
  assert.equal(await deliver("invoice.paid", invoice(`sub_${uid}`, "paid")), "granted");
  assert.equal((await periods.doc("stripe_paid").get()).get("quotaTokens"), 100);
});

test("partial refunds leave balances intact and cumulative full refund revokes once", async () => {
  const { deliver, invoice, periods, uid } = await fixture();

  await deliver("invoice.paid", invoice(`sub_${uid}`, "paid"));
  const ref = periods.doc("stripe_paid");

  await ref.update({ usedTokens: 15 });
  const before = await ref.get();
  const wallet = db.collection("tokenWallets").doc(uid);

  await wallet.set({ topupBalanceTokens: 42 });

  for (const amount of [200, 700]) {
    const result = await applyStripeEvent(refundEvent(uid, amount), ["paid"]);

    assert.equal(result.outcome.action, "manual_review");
    assert.deepEqual((await ref.get()).data(), before.data());
  }

  const full = refundEvent(uid, 1000);

  assert.equal((await applyStripeEvent(full, ["paid"])).outcome.action, "revoked");
  const after = await ref.get();

  assert.equal(after.get("quotaTokens"), 15);
  assert.equal(after.get("revokedTokens"), 85);
  assert.equal((await applyStripeEvent(full, ["paid"])).duplicate, true);
  await applyStripeEvent(refundEvent(uid, 1000), ["paid"]);
  await applyStripeEvent(refundEvent(uid, 400), ["paid"]);
  assert.deepEqual((await ref.get()).updateTime, after.updateTime);
  assert.equal((await wallet.get()).get("topupBalanceTokens"), 42);
});

test("full refund before invoice still blocks a grant after a late partial refund", async () => {
  const { deliver, invoice, periods, uid } = await fixture();

  await applyStripeEvent(refundEvent(uid, 1000), ["late"]);
  await applyStripeEvent(refundEvent(uid, 500), ["late"]);
  assert.equal(await deliver("invoice.paid", invoice(`sub_${uid}`, "late")), "ignored");
  assert.equal((await periods.doc("stripe_late").get()).get("quotaTokens"), 0);
});
