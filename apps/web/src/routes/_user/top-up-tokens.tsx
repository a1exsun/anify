import "../../index.css";

import { createFileRoute, Link } from "@tanstack/react-router";
import { useAppI18n } from "@/i18n/useAppI18n";

export const Route = createFileRoute("/_user/top-up-tokens")({
  component: TopUpTokenPage,
});

function TopUpTokenPage() {
  const { t } = useAppI18n();

  return (
    <div className="page usage-page">
      <div className="usage-header">
        <div>
          <h1 className="usage-title">{t("topUpTokens.title")}</h1>
        </div>
        <Link
          className="usage-back-link"
          to="/token-usage"
        >
          ← {t("topUpTokens.backToUsage")}
        </Link>
      </div>

      <section className="plans-section">
        <div className="plan-card">
          <h2 className="plan-name">{t("topUpTokens.packs.tiny.name")}</h2>
          <p className="plan-price">{t("topUpTokens.packs.tiny.price")}</p>
          <p className="plan-desc">{t("topUpTokens.packs.tiny.desc")}</p>
          <button className="btn-primary">{t("topUpTokens.buy")}</button>
        </div>

        <div className="plan-card">
          <h2 className="plan-name">{t("topUpTokens.packs.small.name")}</h2>
          <p className="plan-price">{t("topUpTokens.packs.small.price")}</p>
          <p className="plan-desc">{t("topUpTokens.packs.small.desc")}</p>
          <button className="btn-primary">{t("topUpTokens.buy")}</button>
        </div>

        <div className="plan-card featured">
          <h2 className="plan-name">{t("topUpTokens.packs.medium.name")}</h2>
          <p className="plan-price">{t("topUpTokens.packs.medium.price")}</p>
          <p className="plan-desc">{t("topUpTokens.packs.medium.desc")}</p>
          <button className="btn-primary">{t("topUpTokens.buy")}</button>
        </div>

        <div className="plan-card">
          <h2 className="plan-name">{t("topUpTokens.packs.large.name")}</h2>
          <p className="plan-price">{t("topUpTokens.packs.large.price")}</p>
          <p className="plan-desc">{t("topUpTokens.packs.large.desc")}</p>
          <button className="btn-primary">{t("topUpTokens.buy")}</button>
        </div>

        <div className="plan-card">
          <h2 className="plan-name">{t("topUpTokens.packs.mega.name")}</h2>
          <p className="plan-price">{t("topUpTokens.packs.mega.price")}</p>
          <p className="plan-desc">{t("topUpTokens.packs.mega.desc")}</p>
          <button className="btn-primary">{t("topUpTokens.buy")}</button>
        </div>
      </section>
    </div>
  );
}
