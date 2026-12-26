import type { TokenUsageEvent, TokenUsageSummary } from "../token/types.ts";

export function serializeUsageEvent(event: TokenUsageEvent) {
  return {
    ...event,
    createdAt: event.createdAt.toDate().toISOString(),
  };
}

export function serializeUsageSummaryResponse(summary: TokenUsageSummary) {
  return {
    entitlement: summary.entitlement,
    lifetimeUsedTokens: summary.lifetimeUsedTokens,
    lifetimeUsedUsd: summary.lifetimeUsedUsd,
    remainingUsd: summary.hardLimitUsd === null ? null : Math.max(0, summary.hardLimitUsd - summary.lifetimeUsedUsd),
    userId: summary.userId,
  };
}
