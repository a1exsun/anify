import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import Stripe from "stripe";

import { db } from "../firebaseAdmin.ts";

import { grantFreeTier } from "./service.ts";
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
