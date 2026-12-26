import "./auth-page.css";

import { type ReactNode } from "react";
import { LiquidGlass } from "@/components/ui/liquid-glass";

interface AuthPageShellProps {
  cardDescription?: string;
  cardEyebrow?: string;
  children: ReactNode;
  footer?: ReactNode;
  topAccessory?: ReactNode;
}

export function AuthPageShell({
  cardDescription,
  cardEyebrow,
  children,
  footer,
  topAccessory,
}: AuthPageShellProps) {
  return (
    <div className="auth-page">
      {topAccessory ? <div className="auth-page__top-accessory">{topAccessory}</div> : null}

      <main className="auth-page__content auth-page__content--centered">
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
              {cardEyebrow ? <p aria-level={1} className="auth-page__card-eyebrow" role="heading">{cardEyebrow}</p> : null}
              {cardDescription ? <p className="auth-page__card-description">{cardDescription}</p> : null}
            </div>

            <div className="auth-page__form-block">{children}</div>

            {footer ? <div className="auth-page__footer">{footer}</div> : null}
          </section>
        </LiquidGlass>
      </main>

    </div>
  );
}
