import assert from 'node:assert/strict';
import test from 'node:test';

import { mapSummaryToPlanInfo, type TokenSummaryResponse } from '../src/lib/account/usage-mapper.ts';

function baseSummary(overrides: Partial<TokenSummaryResponse> = {}): TokenSummaryResponse {
  return {
    entitlement: {
      activePeriod: null,
      monthlyQuotaTokens: 0,
      monthlyRemainingTokens: 0,
      monthlyUsedTokens: 0,
      nextEntitlementStart: null,
      periods: [],
      topupRemainingTokens: 0,
      userId: 'user-1',
    },
    lifetimeUsedTokens: 0,
    lifetimeUsedUsd: 0,
    remainingUsd: null,
    userId: 'user-1',
    ...overrides,
  };
}

test('usage mapping treats an account without a current entitlement as pay as you go', () => {
  const plan = mapSummaryToPlanInfo(baseSummary({
    entitlement: {
      activePeriod: null,
      monthlyQuotaTokens: 0,
      monthlyRemainingTokens: 0,
      monthlyUsedTokens: 0,
      nextEntitlementStart: null,
      periods: [],
      topupRemainingTokens: 25,
      userId: 'user-1',
    },
  }));

  assert.equal(plan.type, 'payg');
  assert.equal(plan.quotaTokens, undefined);
  assert.equal(plan.monthlyRemainingTokens, undefined);
  assert.equal(plan.topupRemainingTokens, 25);
});

test('usage mapping keeps exhausted current monthly card quota and usage totals', () => {
  const plan = mapSummaryToPlanInfo(baseSummary({
    entitlement: {
      activePeriod: {
        periodEnd: '2026-05-01T00:00:00.000Z',
        periodId: 'period-1',
        periodStart: '2026-04-01T00:00:00.000Z',
        quotaTokens: 100,
        remainingTokens: 0,
        source: 'redemption_code',
        status: 'exhausted',
        usedTokens: 100,
      },
      monthlyQuotaTokens: 100,
      monthlyRemainingTokens: 0,
      monthlyUsedTokens: 100,
      nextEntitlementStart: null,
      periods: [],
      topupRemainingTokens: 0,
      userId: 'user-1',
    },
  }));

  assert.equal(plan.type, 'subscription');
  assert.equal(plan.quotaTokens, 100);
  assert.equal(plan.monthlyRemainingTokens, 0);
  assert.equal(plan.usedTokens, 100);
});
