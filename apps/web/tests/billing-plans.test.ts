import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildCheckoutSession,
  findSubscribedPlan,
  listBillingPlans,
  type BillingConfig,
} from '../src/lib/account/billing-plans.ts';

const config: BillingConfig = {
  plans: {
    tier30: { description: '', multiplier: 5, order: 2, overageMeteredPriceId: null, priceId: 'price_30', title: '$30', tokensPerPeriod: 5 },
    free: { description: '', multiplier: 1, order: 0, overageMeteredPriceId: null, priceId: null, title: 'Free', tokensPerPeriod: 1 },
    tier10: { description: '', multiplier: 1, order: 1, overageMeteredPriceId: 'price_10_meter', priceId: 'price_10', title: '$10', tokensPerPeriod: 2 },
  },
};

test('billing plans are listed by configured order with their tier key', () => {
  assert.deepEqual(listBillingPlans(config).map((plan) => plan.tier), ['free', 'tier10', 'tier30']);
  assert.deepEqual(listBillingPlans(undefined), []);
});

test('checkout sessions carry only the configured price ids and the tier', () => {
  const [, tier10, tier30] = listBillingPlans(config);

  assert.deepEqual(buildCheckoutSession(tier10, 'https://anify.ai/account'), {
    cancel_url: 'https://anify.ai/account',
    line_items: [{ price: 'price_10', quantity: 1 }, { price: 'price_10_meter' }],
    metadata: { tier: 'tier10' },
    mode: 'subscription',
    success_url: 'https://anify.ai/account?checkout=success',
  });
  assert.deepEqual(buildCheckoutSession(tier30, 'https://anify.ai/account').line_items, [{ price: 'price_30', quantity: 1 }]);
});

test('the free tier cannot be checked out', () => {
  const [free] = listBillingPlans(config);

  assert.throws(() => buildCheckoutSession(free, 'https://anify.ai/account'));
});

test('the subscribed plan is matched by any subscription price id', () => {
  const plans = listBillingPlans(config);

  assert.equal(findSubscribedPlan(plans, ['price_10_meter', 'price_10'])?.tier, 'tier10');
  assert.equal(findSubscribedPlan(plans, ['price_other']), null);
  assert.equal(findSubscribedPlan([{ ...plans[1], previousPriceIds: ['price_old'] }], ['price_old'])?.tier, 'tier10');
});
