import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { Timestamp } from "firebase-admin/firestore";

import { db } from "../firebaseAdmin.ts";
import { getOrCreateWallet } from "../token/service.ts";

import {
  addMonthlyCardDuration,
  buildEntitlementSummary,
  buildRedemptionCodeId,
  deriveEntitlementStatus,
  normalizeRedemptionCode,
  redeemMonthlyCardCode,
} from "./service.ts";
import type { EntitlementPeriodDocument } from "./types.ts";

test("addMonthlyCardDuration adds a fixed 30-day monthly card duration", () => {
  const result = addMonthlyCardDuration(new Date("2026-01-31T12:34:56.789Z"));

  assert.equal(result.toISOString(), "2026-03-02T12:34:56.789Z");
});

test("normalizeRedemptionCode and buildRedemptionCodeId avoid raw code document ids", () => {
  const compactCode = normalizeRedemptionCode(" red 123 ");
  const spacedCodeId = buildRedemptionCodeId(" red 123 ");
  const compactCodeId = buildRedemptionCodeId("RED123");

  assert.equal(compactCode, "RED123");
  assert.equal(spacedCodeId, compactCodeId);
  assert.notEqual(spacedCodeId, compactCode);
  assert.match(spacedCodeId, /^[a-f0-9]{64}$/u);
});

test("deriveEntitlementStatus derives exhausted instead of trusting stored status", () => {
  const period: EntitlementPeriodDocument = {
    createdAt: Timestamp.fromDate(new Date("2026-04-01T00:00:00.000Z")),
    periodEnd: Timestamp.fromDate(new Date("2026-05-01T00:00:00.000Z")),
    periodStart: Timestamp.fromDate(new Date("2026-04-01T00:00:00.000Z")),
    quotaTokens: 100,
    source: "redemption_code",
    sourceCodeId: "code-id",
    updatedAt: Timestamp.fromDate(new Date("2026-04-01T00:00:00.000Z")),
    usedTokens: 100,
    userId: "user-1",
  };

  assert.equal(deriveEntitlementStatus(period, new Date("2026-04-15T00:00:00.000Z")), "exhausted");
});

test("buildEntitlementSummary keeps exhausted current monthly period totals", () => {
  const period: EntitlementPeriodDocument = {
    createdAt: Timestamp.fromDate(new Date("2026-04-01T00:00:00.000Z")),
    periodEnd: Timestamp.fromDate(new Date("2026-05-01T00:00:00.000Z")),
    periodStart: Timestamp.fromDate(new Date("2026-04-01T00:00:00.000Z")),
    quotaTokens: 100,
    source: "redemption_code",
    sourceCodeId: "code-id",
    updatedAt: Timestamp.fromDate(new Date("2026-04-15T00:00:00.000Z")),
    usedTokens: 100,
    userId: "user-1",
  };

  const summary = buildEntitlementSummary(
    "user-1",
    [{ data: period, id: "period-1" }],
    new Date("2026-04-15T00:00:00.000Z"),
    0,
  );

  assert.equal(summary.activePeriod?.status, "exhausted");
  assert.equal(summary.monthlyQuotaTokens, 100);
  assert.equal(summary.monthlyRemainingTokens, 0);
  assert.equal(summary.monthlyUsedTokens, 100);
});

test("usable paid periods outrank free without replacing remaining or scheduled entitlements", () => {
  const now = new Date("2026-04-15");
  const ts = (day: number) => Timestamp.fromDate(new Date(Date.UTC(2026, 3, day)));

  function period(source: EntitlementPeriodDocument["source"], start: number, end: number, usedTokens = 0) {
    return {
      data: {
        createdAt: ts(start),
        periodEnd: ts(end),
        periodStart: ts(start),
        quotaTokens: 100,
        source,
        updatedAt: ts(start),
        usedTokens,
        userId: "user",
      },
      id: source,
    };
  }
  const free = period("free_tier", 1, 30, 10);
  const paid = period("stripe_invoice", 5, 20, 30);
  const next = period("redemption_code", 30, 60);
  const revoked = period("stripe_invoice", 22, 22);

  assert.equal(deriveEntitlementStatus({ ...revoked.data, revokedAt: ts(14) }, now), "expired");
  const summary = buildEntitlementSummary("user", [next, paid, free], now, 7);

  assert.equal(summary.activePeriod?.source, "stripe_invoice");
  assert.equal(summary.monthlyRemainingTokens, 70);
  assert.equal(summary.topupRemainingTokens, 7);
  assert.equal(summary.nextEntitlementStart, ts(30).toDate().toISOString());
  assert.deepEqual(
    summary.periods.map((p) => p.remainingTokens),
    [90, 70, 100],
  );
  assert.equal(buildEntitlementSummary("user", [free, paid], ts(20).toDate(), 0).monthlyRemainingTokens, 90);
  const exhausted = period("stripe_invoice", 5, 20, 100);

  assert.equal(buildEntitlementSummary("user", [free, exhausted], now, 0).activePeriod?.source, "free_tier");
  const redeemed = period("redemption_code", 3, 20);

  assert.equal(buildEntitlementSummary("user", [free, redeemed], now, 0).activePeriod?.source, "redemption_code");
});

async function newUser() {
  await db.doc("billing/config").set({ plans: { free: { priceId: null, tokensPerPeriod: 10 } } });
  const uid = randomUUID();

  await getOrCreateWallet(uid);

  return uid;
}

async function card(data: object = {}) {
  const code = randomUUID();

  await db.doc(`redemptionCodes/${buildRedemptionCodeId(code)}`).set(data);

  return code;
}

test("a card starts at once beside the free tier and the next one follows it", async () => {
  const uid = await newUser();
  const first = await redeemMonthlyCardCode(uid, await card({ quotaTokens: 5000 }));

  assert.equal(first.period.status, "active");
  assert.equal(first.entitlement.monthlyRemainingTokens, 5000);
  const second = await redeemMonthlyCardCode(uid, await card());

  assert.equal(second.period.periodStart, first.period.periodEnd);
});

test("a code with a wrong quota is refused and works after its repair", async () => {
  const uid = await newUser();
  const code = await card();
  const ref = db.doc(`redemptionCodes/${buildRedemptionCodeId(code)}`);

  for (const quotaTokens of ["100", 0, -5, 1.5, 1e300]) {
    await ref.set({ quotaTokens });
    await assert.rejects(redeemMonthlyCardCode(uid, code), /not a positive integer/u);
    assert.deepEqual((await ref.get()).data(), { quotaTokens });
  }

  await ref.set({ quotaTokens: 100 });
  assert.equal((await redeemMonthlyCardCode(uid, code)).period.quotaTokens, 100);
});
