import "./auth-page.css";

import { ArrowRight } from "lucide-react";
import { type ReactNode } from "react";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import { cn } from "@/lib/utils";

interface AuthAction {
  disabled?: boolean;
  key: string;
  label: string;
  onClick: () => void;
}

interface AuthPageShellProps {
  cardDescription?: string;
  cardEyebrow?: string;
  children: ReactNode;
  footer?: ReactNode;
  heroDescription?: string;
  heroEyebrow?: string;
  heroHighlights?: string[];
  heroTitle?: string;
  note?: ReactNode;
  socialActions?: AuthAction[];
  socialHeading?: string;
  topAccessory?: ReactNode;
}

export function AuthPageShell({
  cardDescription,
  cardEyebrow,
  children,
  footer,
  heroDescription,
  heroEyebrow,
  heroHighlights,
  heroTitle,
  note,
  socialActions,
  socialHeading,
  topAccessory,
}: AuthPageShellProps) {
  const hasHeroContent = Boolean(heroTitle || heroEyebrow || heroDescription || heroHighlights?.length);
  return (
    <div className="auth-page">
      {topAccessory ? <div className="auth-page__top-accessory">{topAccessory}</div> : null}

      <main className={cn("auth-page__content", !hasHeroContent && "auth-page__content--centered")}>
        {hasHeroContent ? (
          <section className="auth-page__hero">
            <div className="auth-page__brand">ANIFY</div>
            {heroEyebrow ? <p className="auth-page__eyebrow">{heroEyebrow}</p> : null}
            {heroTitle ? <h1 className="auth-page__hero-title">{heroTitle}</h1> : null}
            {heroDescription ? <p className="auth-page__hero-description">{heroDescription}</p> : null}
            {heroHighlights?.length ? (
              <div className="auth-page__hero-highlights">
                {heroHighlights.map((highlight) => (
                  <span className="auth-page__hero-chip" key={highlight}>
                    {highlight}
                  </span>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        <LiquidGlass
          aberrationIntensity={1.2}
          blurAmount={18}
          className="auth-page__card-shell"
          cornerRadius={30}
          displacementScale={42}
          padding="20px"
        >
          <section className="auth-page__card">
            <div className="auth-page__card-header">
              {cardEyebrow ? <p className="auth-page__card-eyebrow">{cardEyebrow}</p> : null}
              {cardDescription ? <p className="auth-page__card-description">{cardDescription}</p> : null}
            </div>

            {socialActions?.length ? (
              <div className="auth-page__social-section">
                {socialHeading ? <p className="auth-page__social-heading">{socialHeading}</p> : null}
                <div className="auth-page__social-actions">
                {socialActions.map((action) => (
                    <button
                      className="auth-page__action-shell auth-page__liquid-button-shell"
                      disabled={action.disabled}
                      key={action.key}
                      onClick={action.onClick}
                      type="button"
                    >
                      <LiquidGlass
                        backgroundColor="var(--glass-bg-strong)"
                        blurAmount={14}
                        className="auth-page__liquid-surface"
                        cornerRadius={18}
                        fullWidth
                        fullWidthContentLayout="stretch"
                        padding="0"
                      >
                        <span className="auth-page__action-button">
                          <span>{action.label}</span>
                          <ArrowRight aria-hidden="true" size={18} strokeWidth={2.1} />
                        </span>
                      </LiquidGlass>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="auth-page__form-block">{children}</div>

            {note ? <div className="auth-page__note">{note}</div> : null}
            {footer ? <div className="auth-page__footer">{footer}</div> : null}
          </section>
        </LiquidGlass>
      </main>

    </div>
  );
}
