import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";

import Stripe from "stripe";

import { db } from "../firebaseAdmin.ts";
import { getUsageSummary } from "../token/service.ts";

import { applyStripeEvent, grantFreeTier } from "./service.ts";
import { handleStripeWebhook } from "./stripe-webhook.ts";

function localStripe(port: number) {
  return new Stripe("rk_test_unused", { host: "127.0.0.1", maxNetworkRetries: 0, port, protocol: "http" });
}

const CONFIG = { stripe: localStripe(1), webhookSecret: "whsec_test" };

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

const PLANS = {
  plans: {
    free: { priceId: null, tokensPerPeriod: 10 },
    paid: { priceId: "price_test", tokensPerPeriod: 100 },
  },
};

async function fixture(config = CONFIG) {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? "", /^127\.0\.0\.1:/u, "start with node --run test");
  const uid = randomUUID();
  const customer = `cus_${uid}`;
  const periods = db.collection("users").doc(uid).collection("entitlementPeriods");
  const now = Math.floor(Date.now() / 1000);

  await db.doc("billing/config").set(PLANS);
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
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: config.webhookSecret });
    const { res, sent } = response();

    await handleStripeWebhook(
      {
        header: (name) => (name === "stripe-signature" ? signature : undefined),
        method: "POST",
        rawBody: Buffer.from(payload),
      },
      res,
      config,
    );
    assert.deepEqual(sent, { body: { duplicate, received: true }, status: 200 });

    return (await db.collection("stripeWebhookEvents").doc(id).get()).get("outcome.action") as string;
  }

  function invoice(subscription: string, id: string, price = "price_test") {
    return {
      billing_reason: "subscription_cycle",
      id,
      lines: {
        data: [{ period: { end: now + 3600, start: now - 10 }, pricing: { price_details: { price } } }],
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
  assert.equal(await deliver("invoice.paid", invoice(sub, "late")), "manual_review");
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
  assert.equal(await deliver("invoice.paid", paid), "ignored");
  assert.equal(await deliver("invoice.paid", invoice(sub, "later")), "manual_review");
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

test("signed partial refund before invoice queues review once without blocking payment", async (t) => {
  const { deliver, invoice, periods, uid } = await fixture();
  const partial = refund(uid, 200);
  const log = t.mock.method(process.stderr, "write", () => true);

  assert.equal(await deliver("charge.refunded", partial, "partial"), "manual_review");
  await deliver("charge.refunded", partial, "partial", true);
  const errors = log.mock.calls.map((call) => String(call.arguments[0])).filter((entry) => entry.includes('"severity":"ERROR"'));

  log.mock.restore();
  assert.equal(errors.length, 1);
  assert.match(errors[0] ?? "", /needs a manual review/u);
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

  await applyStripeEvent(refundEvent(uid, 1000), ["late", "late"]);
  await applyStripeEvent(refundEvent(uid, 500), ["late"]);
  assert.equal(await deliver("invoice.paid", invoice(`sub_${uid}`, "late")), "ignored");
  assert.equal((await periods.doc("stripe_late").get()).get("quotaTokens"), 0);
});

test("first Checkout invoice and refunds reach the wallet summary through signed events and Stripe HTTP", async (t) => {
  const requests: Array<{ method?: string; url: URL; version?: string | string[] }> = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");

    requests.push({ method: req.method, url, version: req.headers["stripe-version"] });
    res.setHeader("content-type", "application/json");

    if (requests.length === 1 || requests.length > 3) {
      res.writeHead(503).end(JSON.stringify({ error: { message: "synthetic outage", type: "api_error" } }));

      return;
    }

    const next = url.searchParams.has("starting_after");

    res.end(
      JSON.stringify({
        data: [
          {
            id: next ? "inpay_second" : "inpay_first",
            invoice: next ? { id: "in_checkout" } : "in_other",
            object: "invoice_payment",
            payment: { payment_intent: "pi_checkout", type: "payment_intent" },
            status: "paid",
          },
        ],
        has_more: !next,
        object: "list",
        url: "/v1/invoice_payments",
      }),
    );
  });

  server.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await once(server, "listening");
  const address = server.address();

  assert.ok(address && typeof address !== "string");
  const { deliver, invoice, periods, uid } = await fixture({ ...CONFIG, stripe: localStripe(address.port) });
  const wallet = db.collection("tokenWallets").doc(uid);
  const initial = await getUsageSummary(uid);
  const originalWallet = await wallet.get();

  assert.equal(initial.entitlement.activePeriod?.source, "free_tier");
  const subscription = `sub_${uid}`;
  const paid = {
    ...invoice(subscription, "in_checkout"),
    amount_paid: 1000,
    billing_reason: "subscription_create",
    currency: "usd",
    status: "paid",
  };

  assert.equal(
    await deliver("checkout.session.completed", {
      id: "cs_test",
      invoice: paid.id,
      mode: "subscription",
      payment_status: "paid",
      subscription,
    }),
    "ignored",
  );
  assert.equal((await periods.get()).size, 1);
  assert.equal(await deliver("invoice.paid", paid, "first"), "granted");
  await deliver("invoice.paid", paid, "first", true);
  assert.equal(await deliver("invoice.paid", paid), "ignored");
  const summary = await getUsageSummary(uid);

  assert.equal(summary.entitlement.activePeriod?.periodId, "stripe_in_checkout");
  assert.equal(summary.entitlement.monthlyRemainingTokens, 100);
  assert.equal(summary.entitlement.periods.length, 2);
  assert.equal(summary.topupBalanceTokens, initial.topupBalanceTokens);
  const partial = { ...refund(uid, 300), payment_intent: "pi_checkout" };

  assert.equal(await deliver("charge.refunded", partial, "partial"), "manual_review");
  await deliver("charge.refunded", partial, "partial", true);
  assert.equal(requests.length, 0);
  assert.equal((await getUsageSummary(uid)).entitlement.monthlyRemainingTokens, 100);
  const full = { ...refund(uid, 1000), payment_intent: "pi_checkout" };

  await assert.rejects(deliver("charge.refunded", full, "full"), /synthetic outage/u);
  assert.equal((await db.doc(`stripeWebhookEvents/evt_${uid}full`).get()).exists, false);
  assert.equal((await getUsageSummary(uid)).entitlement.monthlyRemainingTokens, 100);
  assert.equal(await deliver("charge.refunded", full, "full"), "revoked");
  assert.equal(requests.length, 3);
  assert.equal(requests[2]?.url.searchParams.get("starting_after"), "inpay_first");

  for (const { method, url, version } of requests) {
    assert.equal(method, "GET");
    assert.equal(version, "2026-11-18.endive");
    assert.equal(url.pathname, "/v1/invoice_payments");
    assert.equal(url.searchParams.get("payment[type]"), "payment_intent");
    assert.equal(url.searchParams.get("payment[payment_intent]"), "pi_checkout");
    assert.equal(url.searchParams.get("status"), "paid");
  }

  const ref = periods.doc("stripe_in_checkout");
  const revoked = await ref.get();

  assert.equal(revoked.get("revokedTokens"), 100);
  assert.equal((await periods.doc("stripe_in_other").get()).get("revokedReason"), "refund");
  await deliver("charge.refunded", full, "full", true);
  assert.equal(requests.length, 3);
  assert.deepEqual((await ref.get()).updateTime, revoked.updateTime);
  const restored = await getUsageSummary(uid);

  assert.equal(restored.entitlement.activePeriod?.source, "free_tier");
  assert.equal(restored.entitlement.monthlyRemainingTokens, 10);
  assert.deepEqual((await wallet.get()).updateTime, originalWallet.updateTime);
});

test("a paid invoice without a usable plan fails until billing/config is repaired", async () => {
  const { deliver, invoice, periods, uid } = await fixture();
  const config = db.doc("billing/config");
  const paid = (plan: object) => ({ plans: { ...PLANS.plans, paid: plan } });

  for (const [id, broken] of [
    ["missing", null],
    ["replaced", paid({ priceId: "price_new", tokensPerPeriod: 100 })],
    ["text", paid({ priceId: "price_test", tokensPerPeriod: "100" })],
  ] as const) {
    const deliverPaid = async () => await deliver("invoice.paid", invoice(`sub_${uid}`, id), id);

    await (broken ? config.set(broken) : config.delete());
    await assert.rejects(deliverPaid(), /no plan in billing\/config/u, id);
    assert.equal((await db.doc(`stripeWebhookEvents/evt_${uid}${id}`).get()).exists, false);
    await config.set(PLANS);
    assert.equal(await deliverPaid(), "granted");
    assert.equal((await periods.doc(`stripe_${id}`).get()).get("quotaTokens"), 100);
  }

  await config.set(paid({ previousPriceIds: ["price_test"], priceId: "price_new", tokensPerPeriod: 100 }));
  assert.equal(await deliver("invoice.paid", invoice(`sub_${uid}`, "renewed")), "granted");
});

test("events of another product in the same Stripe account do not fail", async () => {
  const { deliver, invoice, uid } = await fixture();
  const customer = `cus_other_${uid}`;
  const subscription = (id: string) => ({ customer, id: `sub_other_${uid}`, items: { data: [{ price: { id } }] } });
  const refunded = refundEvent(uid, 1000);

  refunded.data.object.customer = customer;

  assert.equal(await deliver("invoice.paid", { ...invoice("sub_other", "other", "price_other"), customer }), "ignored");
  assert.equal(await deliver("customer.subscription.deleted", subscription("price_other")), "ignored");
  assert.equal((await applyStripeEvent(refunded, ["in_other"])).outcome.action, "manual_review");

  // A price of ours without a user is a missing link, which must not be passed over.
  await assert.rejects(deliver("invoice.paid", { ...invoice("sub_other", "unlinked"), customer }), /no Firebase user/u);
  await assert.rejects(deliver("customer.subscription.deleted", subscription("price_test")), /no Firebase user/u);
});
