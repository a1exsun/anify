import { createFileRoute, Link } from "@tanstack/react-router";
import React from "react";

import { formatDate, formatDateTime, formatNumber } from "@/i18n/format";
import { useAppI18n } from "@/i18n/useAppI18n";
import {
  getCurrentAccountSession,
  loadUsageOverview,
  mapEventsToLogs,
  mapSummaryToPlanInfo,
  observeAccountSession,
  type AccountSession,
  type PlanInfo,
  type PlanType,
  type UsageLog,
} from "@/lib/account";
import styles from "./token-usage.module.css";

export const Route = createFileRoute("/_user/token-usage")({
  component: TokenUsagePage,
});

/* payg users */
function PaygPanel({ plan }: { plan: PlanInfo }) {
  const { t } = useAppI18n();

  return (
    <section className={styles.cards}>
      <div className={`${styles.card} ${styles.cardMain}`}>
        <div className={styles.cardLabel}>{t("tokenUsage.cards.tokensUsed")}</div>
        <div className={styles.cardValue}>
          {formatNumber(plan.usedTokens)} <span className={styles.unit}>{t("tokenUsage.cards.tokenUnit")}</span>
        </div>
        <div className={styles.cardFoot}>{t("tokenUsage.cards.thisCycle")}</div>
      </div>
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t("tokenUsage.cards.topUpBalance")}</div>
        <div className={styles.cardValue}>
          {formatNumber(plan.topupRemainingTokens)} <span className={styles.unit}>{t("tokenUsage.cards.tokenUnit")}</span>
        </div>
        <div className={styles.cardFoot}>{t("tokenUsage.cards.availableForAi")}</div>
      </div>
    </section>
  );
}

/* subscription users */
function SubscriptionPanel({ plan }: { plan: PlanInfo }) {
  const { t } = useAppI18n();
  const quota = plan.quotaTokens ?? 0;
  const used = plan.usedTokens;
  const remaining = plan.monthlyRemainingTokens ?? Math.max(quota - used, 0);
  const ratio = quota > 0 ? Math.min(used / quota, 1) : 0;

  return (
    <section className={styles.cards}>
      <div className={`${styles.card} ${styles.cardMain}`}>
        <div className={styles.cardLabel}>{t("tokenUsage.cards.monthlyRemaining")}</div>
        <div className={styles.cardValue}>
          {formatNumber(remaining)} <span className={styles.unit}>{t("tokenUsage.cards.tokenUnit")}</span>
        </div>
        <div className={styles.progress}>
          <div
            className={styles.progressBar}
            style={{ width: `${ratio * 100}%` }}
          />
        </div>
        <div className={styles.cardFoot}>
          {t("tokenUsage.cards.usedQuota", { used: formatNumber(used), quota: formatNumber(quota) })}
        </div>
      </div>
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t("tokenUsage.cards.topUpBalance")}</div>
        <div className={styles.cardValue}>
          {formatNumber(plan.topupRemainingTokens)} <span className={styles.unit}>{t("tokenUsage.cards.tokenUnit")}</span>
        </div>
        <div className={styles.cardFoot}>{t("tokenUsage.cards.usedAfterMonthly")}</div>
      </div>
    </section>
  );
}

function TokenUsagePage() {
  const { t } = useAppI18n();
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [plan, setPlan] = React.useState<null | PlanInfo>(null);
  const [logs, setLogs] = React.useState<UsageLog[]>([]);
  const [user, setUser] = React.useState<AccountSession | null>(() => getCurrentAccountSession());

  React.useEffect(() => {
    return observeAccountSession((currentUser) => {
      setUser(currentUser);
    });
  }, []);

  // Fetch usage data when user is available
  React.useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    const fetchData = async () => {
      setLoading(true);
      setError(null);

      try {
        const overview = await loadUsageOverview(20);

        setPlan(mapSummaryToPlanInfo(overview.summary));
        setLogs(mapEventsToLogs(overview.events));
      } catch (err) {
        console.error("Failed to fetch usage data:", err);
        setError(err instanceof Error ? err.message : t("tokenUsage.loadFailedGeneric"));
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [user]);

  if (loading) {
    return <div className={styles.page}>{t("tokenUsage.loadingUsage")}</div>;
  }

  if (!user) {
    return (
      <div className={styles.page}>
        <p>{t("tokenUsage.loginPromptStart")} <Link to="/login">{t("auth.login.signIn")}</Link> {t("tokenUsage.loginPromptEnd")}</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.page}>
        <p className={styles.error}>{t("tokenUsage.errorWithReason", { error })}</p>
        <Link to="/adventure">← {t("tokenUsage.backToAdventure")}</Link>
      </div>
    );
  }

  if (!plan) {
    return <div className={styles.page}>{t("tokenUsage.noData")}</div>;
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{t("tokenUsage.title")}</h1>
          <p className={styles.subtitle}>
            {t("tokenUsage.usageCycle", { start: formatDate(plan.periodStart), end: formatDate(plan.periodEnd) })}
          </p>
        </div>
        <Link
          className={styles.backLink}
          to="/adventure"
        >
          ← {t("tokenUsage.backToAdventure")}
        </Link>
      </div>

      {plan.type === "subscription" ?
        <SubscriptionPanel plan={plan} />
      : <PaygPanel plan={plan} />}

      {/* 统一的充值 / 订阅入口 */}
      <UsageActions planType={plan.type} />

      <UsageTable logs={logs} />
    </div>
  );
}

/* top-up */
function UsageActions({ planType }: { planType: PlanType }) {
  const { t } = useAppI18n();

  return (
    <section className={styles.actions}>
      {planType === "subscription" ?
        <>
          <p className={styles.actionsText}>{t("tokenUsage.actions.adjustPlan")}</p>
          <div className={styles.actionsButtons}>
            <Link
              className={styles.btnPrimary}
              to="/subscription-plans"
            >
              {t("tokenUsage.actions.manageSubscription")}
            </Link>
            <Link
              className={styles.btnSecondary}
              to="/top-up-tokens"
            >
              {t("tokenUsage.actions.buyExtraTokens")}
            </Link>
          </div>
        </>
      : <>
          <p className={styles.actionsText}>{t("tokenUsage.actions.subscribeOrTopUp")}</p>
          <div className={styles.actionsButtons}>
            <Link
              className={styles.btnPrimary}
              to="/subscription-plans"
            >
              {t("tokenUsage.actions.viewPlans")}
            </Link>
            <Link
              className={styles.btnSecondary}
              to="/top-up-tokens"
            >
              {t("tokenUsage.actions.addTokensOnce")}
            </Link>
          </div>
        </>
      }
    </section>
  );
}

function UsageTable({ logs }: { logs: UsageLog[] }) {
  const { t } = useAppI18n();

  if (!logs.length) {
    return (
      <section className={styles.tableWrapper}>
        <h2 className={styles.sectionTitle}>{t("tokenUsage.table.title")}</h2>
        <p className={styles.empty}>{t("tokenUsage.table.empty")}</p>
      </section>
    );
  }

  return (
    <section className={styles.tableWrapper}>
      <h2 className={styles.sectionTitle}>{t("tokenUsage.table.title")}</h2>
      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{t("tokenUsage.table.time")}</th>
              <th>{t("tokenUsage.table.feature")}</th>
              <th>{t("tokenUsage.table.tokens")}</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id}>
                <td>{formatDateTime(log.createdAt)}</td>
                {/* A zero-width space lets a name in code break between its words. */}
                <td>{log.feature?.replaceAll("_", "_\u200b") ?? t("tokenUsage.table.otherFeature")}</td>
                <td>{formatNumber(log.totalTokens)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
