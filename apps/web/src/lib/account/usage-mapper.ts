export type PlanType = 'payg' | 'subscription';

export interface PlanInfo {
  monthlyRemainingTokens?: number;
  periodEnd: string;
  periodStart: string;
  quotaTokens?: number;
  topupRemainingTokens: number;
  type: PlanType;
  usedTokens: number;
}

export interface UsageLog {
  costUsd: number;
  createdAt: string;
  feature: string;
  id: string;
  model: string;
  totalTokens: number;
}

export interface EntitlementPeriodResponse {
  periodEnd: string;
  periodId: string;
  periodStart: string;
  quotaTokens: number;
  remainingTokens: number;
  source: 'free_tier' | 'redemption_code' | 'stripe_invoice';
  status: 'active' | 'exhausted' | 'expired' | 'scheduled';
  usedTokens: number;
}

export interface EntitlementSummaryResponse {
  activePeriod: EntitlementPeriodResponse | null;
  monthlyQuotaTokens: number;
  monthlyRemainingTokens: number;
  monthlyUsedTokens: number;
  nextEntitlementStart: string | null;
  periods: EntitlementPeriodResponse[];
  topupRemainingTokens: number;
  userId: string;
}

export interface TokenSummaryResponse {
  entitlement: EntitlementSummaryResponse;
  lifetimeUsedTokens: number;
  lifetimeUsedUsd: number;
  remainingUsd: number | null;
  userId: string;
}

export interface TokenEventResponse {
  costUsd: number;
  createdAt: string;
  direction: 'credit' | 'debit';
  id: string;
  inputTokens: number;
  meta?: {
    feature?: string;
    source?: string;
  };
  model: string;
  outputTokens: number;
  totalTokens: number;
  userId: string;
}

export interface TokenEventsResponse {
  items: TokenEventResponse[];
  total: number;
}

export interface AccountUsageOverview {
  events: TokenEventResponse[];
  recentDebitEvents: TokenEventResponse[];
  summary: TokenSummaryResponse;
}

function getCurrentMonthlyPeriod(summary: TokenSummaryResponse): EntitlementPeriodResponse | null {
  return summary.entitlement.activePeriod;
}

export function mapSummaryToPlanInfo(summary: TokenSummaryResponse): PlanInfo {
  const now = new Date();
  const defaultPeriodStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const defaultPeriodEnd = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
    23,
    59,
    59,
  ).toISOString();
  const currentMonthlyPeriod = getCurrentMonthlyPeriod(summary);

  return {
    monthlyRemainingTokens: currentMonthlyPeriod?.remainingTokens,
    periodEnd: currentMonthlyPeriod?.periodEnd ?? defaultPeriodEnd,
    periodStart: currentMonthlyPeriod?.periodStart ?? defaultPeriodStart,
    quotaTokens: currentMonthlyPeriod?.quotaTokens,
    topupRemainingTokens: summary.entitlement.topupRemainingTokens,
    type: currentMonthlyPeriod ? 'subscription' : 'payg',
    usedTokens: currentMonthlyPeriod?.usedTokens ?? summary.lifetimeUsedTokens,
  };
}

export function mapEventsToLogs(events: TokenEventResponse[]): UsageLog[] {
  return events.map((event) => ({
    costUsd: event.costUsd,
    createdAt: event.createdAt,
    feature: event.meta?.feature ?? event.model,
    id: event.id,
    model: event.model,
    totalTokens: event.totalTokens,
  }));
}
