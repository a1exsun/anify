import assert from "node:assert/strict";
import test from "node:test";

import { Timestamp } from "firebase-admin/firestore";

import {
  addMonthlyCardDuration,
  buildEntitlementSummary,
  buildRedemptionCodeId,
  deriveEntitlementStatus,
  normalizeRedemptionCode,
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
