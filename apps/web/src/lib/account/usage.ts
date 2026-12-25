import { requestAccountApi } from './transport';
import {
  mapEventsToLogs,
  mapSummaryToPlanInfo,
  type AccountUsageOverview,
  type TokenEventsResponse,
  type TokenSummaryResponse,
} from './usage-mapper';

export { mapEventsToLogs, mapSummaryToPlanInfo };
export type {
  AccountUsageOverview,
  PlanInfo,
  PlanType,
  TokenEventResponse,
  TokenSummaryResponse,
  UsageLog,
} from './usage-mapper';

async function fetchTokenSummary(): Promise<TokenSummaryResponse> {
  return requestAccountApi<TokenSummaryResponse>({
    path: '/account/usage/summary',
  });
}

async function fetchTokenEvents(
  limit = 20,
  offset = 0,
): Promise<TokenEventsResponse> {
  return requestAccountApi<TokenEventsResponse>({
    path: `/account/usage/events?limit=${limit}&offset=${offset}`,
  });
}

export async function loadUsageOverview(
  recentLimit = 5,
): Promise<AccountUsageOverview> {
  const [summary, events] = await Promise.all([
    fetchTokenSummary(),
    fetchTokenEvents(recentLimit),
  ]);

  return {
    events: events.items,
    recentDebitEvents: events.items.filter((event) => event.direction === 'debit'),
    summary,
  };
}
