import { AccountError } from './errors';
import { requestAccountApi } from './transport';
import type { TokenSummaryResponse } from './usage';

export interface RedeemMonthlyCardCodeResponse {
  summary?: TokenSummaryResponse;
}

export async function redeemMonthlyCardCode(code: string): Promise<RedeemMonthlyCardCodeResponse> {
  const normalizedCode = code.trim();

  if (!normalizedCode) {
    throw new AccountError('redemption-code-required', 'Please enter a redemption code.');
  }

  return requestAccountApi<RedeemMonthlyCardCodeResponse>({
    method: 'POST',
    path: '/account/billing/redeem-code',
    body: { code: normalizedCode },
  });
}
