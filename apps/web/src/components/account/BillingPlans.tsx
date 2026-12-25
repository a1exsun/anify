import React from 'react';

import { formatNumber } from '@/i18n/format';
import { useAppI18n } from '@/i18n/useAppI18n';
import {
  CHECKOUT_SUCCESS_QUERY,
  findSubscribedPlan,
  getCurrentAccountSession,
  observeAccountSession,
  type AccountSession,
  type BillingPlan,
} from '@/lib/account';
import {
  createCheckoutUrl,
  loadBillingPlans,
  observeActiveSubscription,
  type ActiveSubscription,
} from '@/lib/account/billing';

/** Plan picker backed by `billing/config`; prices and copy come only from that document. */
export function BillingPlans() {
  const { t } = useAppI18n();
  const [user, setUser] = React.useState<AccountSession | null>(() => getCurrentAccountSession());
  const [plans, setPlans] = React.useState<BillingPlan[] | null>(null);
  const [subscription, setSubscription] = React.useState<ActiveSubscription | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pendingTier, setPendingTier] = React.useState<string | null>(null);
  const checkoutReturned = window.location.search.includes(CHECKOUT_SUCCESS_QUERY);

  React.useEffect(() => observeAccountSession(setUser), []);

  React.useEffect(() => {
    if (!user) {
      return;
    }

    loadBillingPlans()
      .then(setPlans)
      .catch((loadError: unknown) => {
        setError(t('subscriptionPlans.billing.loadFailed', { error: (loadError as Error).message }));
      });

    return observeActiveSubscription(user.uid, setSubscription, (subscriptionError) => {
      setError(t('subscriptionPlans.billing.loadFailed', { error: subscriptionError.message }));
    });
  }, [t, user]);

  const subscribe = async (plan: BillingPlan) => {
    if (!user) {
      return;
    }

    setError(null);
    setPendingTier(plan.tier);

    try {
      window.location.assign(await createCheckoutUrl(user.uid, plan, `${window.location.origin}/subscription-plans`));
    } catch (checkoutError) {
      setError(t('subscriptionPlans.billing.checkoutFailed', { error: (checkoutError as Error).message }));
      setPendingTier(null);
    }
  };

  const subscribedPlan = plans && subscription ? findSubscribedPlan(plans, subscription.priceIds) : null;

  return (
    <section className="rounded-3xl border border-zinc-800 bg-zinc-900/70 p-6 text-zinc-100 shadow-2xl">
      <h2 className="text-2xl font-semibold text-white">{t('subscriptionPlans.billing.title')}</h2>
      <p className="mt-2 text-base leading-6 text-zinc-400">{t('subscriptionPlans.billing.subtitle')}</p>

      {!user && <p className="mt-4 text-base text-zinc-300">{t('subscriptionPlans.billing.loginRequired')}</p>}
      {checkoutReturned && !subscription && (
        <p className="mt-4 text-base text-emerald-300">{t('subscriptionPlans.billing.checkoutSuccess')}</p>
      )}
      {subscription && (
        <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-base">
          <p className="font-medium text-white">
            {subscribedPlan
              ? t('subscriptionPlans.billing.current', { plan: subscribedPlan.title })
              : t('subscriptionPlans.billing.currentUnknown')}
          </p>
          <p className="mt-1 text-zinc-300">{t('subscriptionPlans.billing.status', { status: subscription.status })}</p>
          {subscription.cancelAtPeriodEnd && (
            <p className="mt-1 text-zinc-300">{t('subscriptionPlans.billing.cancelAtPeriodEnd')}</p>
          )}
        </div>
      )}
      {error && <p className="mt-4 text-base text-red-400" role="alert">{error}</p>}

      {user && plans === null && !error && (
        <p className="mt-4 text-base text-zinc-400">{t('subscriptionPlans.billing.loading')}</p>
      )}
      {plans?.length === 0 && <p className="mt-4 text-base text-zinc-400">{t('subscriptionPlans.billing.empty')}</p>}

      {plans && plans.length > 0 && (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {plans.map((plan) => {
            const isCurrent = subscribedPlan?.tier === plan.tier;

            return (
              <li
                className={`flex flex-col rounded-2xl border p-4 ${isCurrent ? 'border-emerald-400/60' : 'border-white/10'}`}
                key={plan.tier}
              >
                <h3 className="text-lg font-semibold text-white">{plan.title}</h3>
                <p className="mt-1 text-base text-zinc-400">{plan.description}</p>
                <p className="mt-3 text-base text-zinc-300">
                  {t('subscriptionPlans.billing.tokensPerPeriod', { tokens: formatNumber(plan.tokensPerPeriod) })}
                </p>
                <div className="mt-4">
                  {plan.priceId === null ? (
                    <p className="text-base text-zinc-400">{t('subscriptionPlans.billing.free')}</p>
                  ) : isCurrent ? (
                    <p className="text-base font-medium text-emerald-300">{t('subscriptionPlans.billing.currentBadge')}</p>
                  ) : (
                    <button
                      className="inline-flex items-center justify-center rounded-2xl border border-white/15 bg-white/10 px-4 py-2 text-base font-medium text-white transition-colors hover:bg-white/15 disabled:opacity-50"
                      disabled={pendingTier !== null || subscription !== null}
                      onClick={() => void subscribe(plan)}
                      type="button"
                    >
                      {pendingTier === plan.tier ? t('subscriptionPlans.billing.redirecting') : t('subscriptionPlans.billing.subscribe')}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
