// Pure helpers for the Stripe subscription plans stored in Firestore `billing/config`.
// The server (apps/billing) owns quota; these shapes are display and checkout input only.

interface BillingPlanConfig {
  description: string;
  multiplier: number;
  order: number;
  overageMeteredPriceId: string | null;
  previousPriceIds?: string[];
  priceId: string | null;
  title: string;
  tokensPerPeriod: number;
}

export interface BillingConfig {
  plans: Record<string, BillingPlanConfig>;
}

export interface BillingPlan extends BillingPlanConfig {
  tier: string;
}

export interface CheckoutSessionFields {
  cancel_url: string;
  line_items: Array<{ price: string; quantity?: number }>;
  metadata: { tier: string };
  mode: 'subscription';
  success_url: string;
}

export const CHECKOUT_SUCCESS_QUERY = 'checkout=success';

export function listBillingPlans(config: BillingConfig | undefined): BillingPlan[] {
  return Object.entries(config?.plans ?? {})
    .map(([tier, plan]) => ({ ...plan, tier }))
    .sort((left, right) => left.order - right.order);
}

/** Mirrors the Firestore rule: the tier's monthly price plus its metered overage price when configured. */
export function buildCheckoutSession(plan: BillingPlan, accountUrl: string): CheckoutSessionFields {
  if (!plan.priceId) {
    throw new Error(`Tier ${plan.tier} has no Stripe price and cannot be purchased.`);
  }

  return {
    cancel_url: accountUrl,
    line_items: [
      { price: plan.priceId, quantity: 1 },
      ...(plan.overageMeteredPriceId ? [{ price: plan.overageMeteredPriceId }] : []),
    ],
    metadata: { tier: plan.tier },
    mode: 'subscription',
    success_url: `${accountUrl}?${CHECKOUT_SUCCESS_QUERY}`,
  };
}

export function findSubscribedPlan(plans: BillingPlan[], subscriptionPriceIds: string[]): BillingPlan | null {
  return (
    plans.find((plan) =>
      [plan.priceId, ...(plan.previousPriceIds ?? [])].some((id) => id !== null && subscriptionPriceIds.includes(id)),
    ) ?? null
  );
}
