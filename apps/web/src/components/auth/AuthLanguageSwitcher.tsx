import { LiquidGlass } from "@/components/ui/liquid-glass";
import { useAppI18n } from "@/i18n/useAppI18n";

export function AuthLanguageSwitcher() {
  const { language, setLanguage, t } = useAppI18n();

  const handleLanguageChange = (nextLanguage: "en" | "zh") => {
    if (nextLanguage === language) {
      return;
    }

    void setLanguage(nextLanguage);
  };

  return (
    <LiquidGlass
      backgroundColor="rgba(8, 10, 14, 0.34)"
      blurAmount={14}
      className="auth-page__language-switcher-shell"
      cornerRadius={999}
      padding="4px"
    >
      <div className="auth-page__language-switcher" role="group" aria-label={t("settings.display.language")}>
        <button
          type="button"
          className={`auth-page__language-option${language === "en" ? " auth-page__language-option--active" : ""}`}
          onClick={() => handleLanguageChange("en")}
        >
          <span>{t("common.language.en")}</span>
        </button>
        <button
          type="button"
          className={`auth-page__language-option${language === "zh" ? " auth-page__language-option--active" : ""}`}
          onClick={() => handleLanguageChange("zh")}
        >
          <span>{t("common.language.zh")}</span>
        </button>
      </div>
    </LiquidGlass>
  );
}
