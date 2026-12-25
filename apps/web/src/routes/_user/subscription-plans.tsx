import { createFileRoute, Link } from "@tanstack/react-router";
import React, { type ChangeEvent, type FormEvent } from "react";

import { BillingPlans } from "@/components/account/BillingPlans";

import { formatDate, formatNumber } from "@/i18n/format";
import { useAppI18n } from "@/i18n/useAppI18n";
import {
  getAccountErrorCode,
  getCurrentAccountSession,
  loadUsageOverview,
  mapSummaryToPlanInfo,
  observeAccountSession,
  redeemMonthlyCardCode,
  type AccountSession,
  type PlanInfo,
} from "@/lib/account";

import styles from "./subscription-plans.module.css";

export const Route = createFileRoute("/_user/subscription-plans")({
  component: SubscriptionPlansPage,
});

function SubscriptionPlansPage() {
  const { t } = useAppI18n();
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [isRedeeming, setIsRedeeming] = React.useState(false);
  const [isLoadingUsage, setIsLoadingUsage] = React.useState(true);
  const [usageError, setUsageError] = React.useState<string | null>(null);
  const [plan, setPlan] = React.useState<PlanInfo | null>(null);
  const [user, setUser] = React.useState<AccountSession | null>(() => getCurrentAccountSession());

  const refreshUsage = React.useCallback(async () => {
    setIsLoadingUsage(true);
    setUsageError(null);

    try {
      const overview = await loadUsageOverview(20);
      setPlan(mapSummaryToPlanInfo(overview.summary));
    } catch (refreshError) {
      console.error("Failed to refresh usage after redemption:", refreshError);
      setPlan(null);
      setUsageError(refreshError instanceof Error ? refreshError.message : t("subscriptionPlans.current.loadFailed"));
    } finally {
      setIsLoadingUsage(false);
    }
  }, [t]);

  React.useEffect(() => {
    return observeAccountSession((currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setPlan(null);
        setIsLoadingUsage(false);
      }
    });
  }, []);

  React.useEffect(() => {
    if (!user) {
      return;
    }

    void refreshUsage();
  }, [refreshUsage, user]);

  const handleCodeChange = (event: ChangeEvent<HTMLInputElement>) => {
    setCode(event.target.value);
    setError(null);
    setSuccess(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!user) {
      setError(t("subscriptionPlans.redeem.errors.unauthorized"));
      return;
    }

    const trimmedCode = code.trim();

    if (!trimmedCode) {
      setError(t("subscriptionPlans.redeem.errors.required"));
      return;
    }

    setIsRedeeming(true);

    try {
      await redeemMonthlyCardCode(trimmedCode);
      setCode("");
      setSuccess(t("subscriptionPlans.redeem.success"));
      await refreshUsage();
    } catch (redeemError) {
      const accountCode = getAccountErrorCode(redeemError);
      let message = t("subscriptionPlans.redeem.errors.generic");

      if (accountCode === "redemption-code-invalid") {
        message = t("subscriptionPlans.redeem.errors.invalid");
      } else if (accountCode === "redemption-code-used") {
        message = t("subscriptionPlans.redeem.errors.used");
      } else if (accountCode === "redemption-code-required") {
        message = t("subscriptionPlans.redeem.errors.required");
      } else if (accountCode === "unauthorized") {
        message = t("subscriptionPlans.redeem.errors.unauthorized");
      }

      console.error("Monthly card redemption failed:", redeemError);
      setError(message);
    } finally {
      setIsRedeeming(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{t("subscriptionPlans.title")}</h1>
          <p className={styles.subtitle}>{t("subscriptionPlans.subtitle")}</p>
        </div>
        <Link
          className={styles.backLink}
          to="/token-usage"
        >
          ← {t("subscriptionPlans.backToUsage")}
        </Link>
      </div>

      <section className={styles.redeemCard}>
        <div>
          <h2 className={styles.sectionTitle}>{t("subscriptionPlans.redeem.title")}</h2>
          <p className={styles.sectionDesc}>{t("subscriptionPlans.redeem.description")}</p>
        </div>

        {!user && (
          <p className={styles.notice}>
            {t("subscriptionPlans.redeem.loginPromptStart")}{" "}
            <Link to="/login">{t("auth.login.signIn")}</Link>{" "}
            {t("subscriptionPlans.redeem.loginPromptEnd")}
          </p>
        )}

        <form className={styles.redeemForm} onSubmit={handleSubmit}>
          <label className={styles.redeemLabel} htmlFor="monthly-card-code">
            {t("subscriptionPlans.redeem.label")}
          </label>
          <div className={styles.redeemControls}>
            <input
              className={styles.redeemInput}
              disabled={isRedeeming || !user}
              id="monthly-card-code"
              onChange={handleCodeChange}
              placeholder={t("subscriptionPlans.redeem.placeholder")}
              value={code}
            />
            <button className={styles.redeemButton} disabled={isRedeeming || !user} type="submit">
              {isRedeeming ? t("subscriptionPlans.redeem.submitting") : t("subscriptionPlans.redeem.submit")}
            </button>
          </div>
        </form>

        {error && <p className={styles.error}>{error}</p>}
        {success && <p className={styles.success}>{success}</p>}
      </section>

      <CurrentMonthlyCard plan={plan} isLoading={isLoadingUsage} error={usageError} />

      <BillingPlans />
    </div>
  );
}

function CurrentMonthlyCard({
  error,
  isLoading,
  plan,
}: {
  error: string | null;
  isLoading: boolean;
  plan: PlanInfo | null;
}) {
  const { t } = useAppI18n();

  if (isLoading) {
    return (
      <section className={styles.currentCard}>
        <h2 className={styles.sectionTitle}>{t("subscriptionPlans.current.title")}</h2>
        <p className={styles.sectionDesc}>{t("subscriptionPlans.current.loading")}</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className={styles.currentCard}>
        <h2 className={styles.sectionTitle}>{t("subscriptionPlans.current.title")}</h2>
        <p className={styles.error}>{t("subscriptionPlans.current.errorWithReason", { error })}</p>
      </section>
    );
  }

  if (!plan || plan.type !== "subscription") {
    return (
      <section className={styles.currentCard}>
        <h2 className={styles.sectionTitle}>{t("subscriptionPlans.current.title")}</h2>
        <p className={styles.sectionDesc}>{t("subscriptionPlans.current.noMonthlyCard")}</p>
        {plan && (
          <p className={styles.currentMetric}>
            {t("subscriptionPlans.current.topUpBalance", {
              tokens: formatNumber(plan.topupRemainingTokens),
            })}
          </p>
        )}
      </section>
    );
  }

  const quotaTokens = plan.quotaTokens ?? 0;
  const remainingTokens = plan.monthlyRemainingTokens ?? Math.max(quotaTokens - plan.usedTokens, 0);

  return (
    <section className={styles.currentCard}>
      <h2 className={styles.sectionTitle}>{t("subscriptionPlans.current.title")}</h2>
      <div className={styles.currentGrid}>
        <p className={styles.currentMetric}>
          {t("subscriptionPlans.current.period", {
            start: formatDate(plan.periodStart),
            end: formatDate(plan.periodEnd),
          })}
        </p>
        <p className={styles.currentMetric}>
          {t("subscriptionPlans.current.remaining", {
            tokens: formatNumber(remainingTokens),
          })}
        </p>
        <p className={styles.currentMetric}>
          {t("subscriptionPlans.current.used", {
            used: formatNumber(plan.usedTokens),
            quota: formatNumber(quotaTokens),
          })}
        </p>
        <p className={styles.currentMetric}>
          {t("subscriptionPlans.current.topUpBalance", {
            tokens: formatNumber(plan.topupRemainingTokens),
          })}
        </p>
      </div>
    </section>
  );
}
