import assert from "node:assert/strict";
import test from "node:test";

import { Timestamp } from "firebase-admin/firestore";

import type { TokenUsageEvent, TokenUsageSummary } from "../token/types.ts";

import { serializeUsageEvent, serializeUsageSummaryResponse } from "./usage-response.ts";

test("serializeUsageSummaryResponse exposes only the canonical account usage contract", () => {
  const summary = {
    createdAt: Timestamp.fromDate(new Date("2026-04-01T00:00:00.000Z")),
    entitlement: {
      activePeriod: null,
      monthlyQuotaTokens: 0,
      monthlyRemainingTokens: 0,
      monthlyUsedTokens: 0,
      nextEntitlementStart: null,
      periods: [],
      topupRemainingTokens: 5000,
      userId: "user-1",
    },
    hardLimitUsd: 5,
    lifetimeUsedTokens: 0,
    lifetimeUsedUsd: 0,
    softLimitUsd: null,
    topupBalanceTokens: 5000,
    updatedAt: Timestamp.fromDate(new Date("2026-04-11T10:00:58.375Z")),
    userId: "user-1",
  } satisfies TokenUsageSummary;

  const payload = serializeUsageSummaryResponse(summary);

  assert.deepEqual(Object.keys(payload).sort(), [
    "entitlement",
    "lifetimeUsedTokens",
    "lifetimeUsedUsd",
    "remainingUsd",
    "userId",
  ]);
  assert.equal(payload.remainingUsd, 5);
});

test("serializeUsageEvent converts createdAt timestamp to ISO string", () => {
  const event = {
    costUsd: 0.42,
    createdAt: Timestamp.fromDate(new Date("2026-04-11T11:12:13.456Z")),
    direction: "debit",
    id: "evt-1",
    inputTokens: 10,
    model: "test-model",
    outputTokens: 20,
    totalTokens: 30,
    userId: "user-1",
  } satisfies TokenUsageEvent;

  const payload = serializeUsageEvent(event);

  assert.equal(payload.createdAt, "2026-04-11T11:12:13.456Z");
});
