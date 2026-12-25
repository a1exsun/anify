import { createFileRoute, Link } from "@tanstack/react-router";
import { useAppI18n } from "@/i18n/useAppI18n";
import styles from "./token-usage.module.css";

const PACKS = ["tiny", "small", "medium", "large", "mega"] as const;

export const Route = createFileRoute("/_user/top-up-tokens")({
  component: TopUpTokenPage,
});

function TopUpTokenPage() {
  const { t } = useAppI18n();

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>{t("topUpTokens.title")}</h1>
        <Link
          className={styles.backLink}
          to="/token-usage"
        >
          ← {t("topUpTokens.backToUsage")}
        </Link>
      </div>

      <section className={styles.cards}>
        {PACKS.map((pack) => (
          <div
            className={styles.card}
            key={pack}
          >
            <h2 className={styles.cardLabel}>{t(`topUpTokens.packs.${pack}.name`)}</h2>
            <p className={styles.cardValue}>{t(`topUpTokens.packs.${pack}.price`)}</p>
            <p className={styles.cardFoot}>{t(`topUpTokens.packs.${pack}.desc`)}</p>
            <div className={styles.cardFoot}>
              <button className={styles.btnPrimary}>{t("topUpTokens.buy")}</button>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
