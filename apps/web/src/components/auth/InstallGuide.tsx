import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  AppWindow,
  ChevronDown,
  Download,
  Ellipsis,
  EllipsisVertical,
  File,
  type LucideIcon,
  Menu,
  Share,
  SquarePlus,
  ToggleRight,
} from "lucide-react";
import { type ReactNode, useEffect } from "react";

import { AuthLanguageSwitcher } from "@/components/auth/AuthLanguageSwitcher";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import { useAppI18n } from "@/i18n/useAppI18n";
import {
  askToInstall,
  detectInstallTarget,
  GUIDE_STEPS,
  type GuideStep,
  type InstallTarget,
  useInstallPrompt,
} from "@/lib/installGuide";

const HOME_SCREEN_STEPS = [
  [SquarePlus, "addToHomeScreen"],
  [ToggleRight, "openAsWebApp"],
] as const;

const MENU_STEPS = {
  iphoneSafari: [[Menu, "pageMenu"], [Share, "share"], [ChevronDown, "viewMore"], ...HOME_SCREEN_STEPS],
  iphoneSafari26: [[Ellipsis, "moreByAddressBar"], [Share, "share"], [Ellipsis, "moreInBottomRow"], ...HOME_SCREEN_STEPS],
  ipadSafari: [[Share, "shareTopRight"], [ChevronDown, "viewMore"], ...HOME_SCREEN_STEPS],
  ipadSafari26: [[Share, "shareTopRight"], [Ellipsis, "moreInBottomRow"], ...HOME_SCREEN_STEPS],
  iosChrome: [[Share, "shareAddressBar"], [ChevronDown, "viewMore"], ...HOME_SCREEN_STEPS],
  androidChrome: [[EllipsisVertical, "moreByAddressBar"], [SquarePlus, "chromeShortcut"], [Download, "chromeInstall"]],
  desktopChrome: [[EllipsisVertical, "chromeMenuClick"], [Share, "chromeSaveAndShare"], [AppWindow, "chromeInstallPage"]],
  macSafari: [[File, "fileMenu"], [SquarePlus, "addToDock"], [Download, "add"]],
} as const satisfies Partial<Record<InstallTarget, readonly (readonly [LucideIcon, string])[]>>;

export function GuideButtonFace({ children, quiet }: { children: ReactNode; quiet?: boolean }) {
  return (
    <LiquidGlass
      backgroundColor={quiet ? "rgba(8, 10, 14, 0.34)" : "rgba(232, 204, 166, 0.35)"}
      blurAmount={14}
      className="auth-page__liquid-surface"
      cornerRadius={18}
      fullWidth
      fullWidthContentLayout="stretch"
      padding="0"
    >
      <span className="auth-page__submit-button">{children}</span>
    </LiquidGlass>
  );
}

function LoginButton({ label }: { label: string }) {
  return (
    <Link className="auth-page__submit-shell auth-page__liquid-button-shell" search={{}} to="/login">
      <GuideButtonFace>{label}</GuideButtonFace>
    </Link>
  );
}

export function InstallGuide({ step: requestedStep }: { step: GuideStep }) {
  const { t } = useAppI18n();
  const navigate = useNavigate();
  const installPrompt = useInstallPrompt();
  const email = useRouterState({ select: (state) => state.location.state.registeredEmail }) ?? t("auth.register.guide.yourEmail");
  const target = detectInstallTarget(
    navigator.userAgent,
    navigator.maxTouchPoints,
    window.matchMedia("(display-mode: standalone)").matches,
  );
  // The installed app only needs the email verified before signing in.
  const step = target === "installed" ? "verify" : requestedStep;
  const menuSteps = target in MENU_STEPS ? MENU_STEPS[target as keyof typeof MENU_STEPS] : null;

  // `state: true` keeps the registered email in this history entry.
  const goTo = (guide: GuideStep) => void navigate({ to: "/register", search: { guide }, state: true });

  useEffect(() => {
    const handleInstalled = () => void navigate({ to: "/register", search: { guide: "open" }, state: true });
    window.addEventListener("appinstalled", handleInstalled);
    return () => window.removeEventListener("appinstalled", handleInstalled);
  }, [navigate]);

  const nextButton = (label: string, onClick: () => void) => (
    <button className="auth-page__submit-shell auth-page__liquid-button-shell" onClick={onClick} type="button">
      <GuideButtonFace>{label}</GuideButtonFace>
    </button>
  );

  return (
    <AuthPageShell
      cardEyebrow={t(`auth.register.guide.${step}.title`)}
      footer={(
        <p>
          {t("auth.register.alreadyHaveAccount")}{" "}
          <Link className="auth-page__inline-link auth-page__footer-link" search={{}} to="/login">
            {t("auth.register.signIn")}
          </Link>
        </p>
      )}
      topAccessory={<AuthLanguageSwitcher />}
    >
      {target === "installed" ? null : (
        <ol aria-label={t("auth.register.guide.progress")} className="auth-page__guide-progress">
          {GUIDE_STEPS.map((item, index) => (
            <li key={item}>
              <button
                aria-current={item === step ? "step" : undefined}
                aria-label={`${index + 1}. ${t(`auth.register.guide.${item}.title`)}`}
                className="auth-page__guide-dot"
                disabled={index >= GUIDE_STEPS.indexOf(step)}
                onClick={() => goTo(item)}
                type="button"
              >
                <span>{index + 1}</span>
              </button>
            </li>
          ))}
        </ol>
      )}

      {step === "verify" ? (
        <>
          <p className="auth-page__card-description">{t("auth.register.success", { email })}</p>
          {target === "installed"
            ? <LoginButton label={t("auth.register.guide.login")} />
            : nextButton(t("auth.register.guide.verify.next"), () => goTo("install"))}
        </>
      ) : step === "open" ? (
        <>
          <p className="auth-page__card-description">
            {t(`auth.register.guide.open.${target === "macSafari" ? "dock" : target === "desktopChrome" || target === "unsupported" ? "desktop" : "homeScreen"}`, { email })}
          </p>
          {/Safari|iosChrome/.test(target) ? (
            <p className="auth-page__card-description">{t("auth.register.guide.open.separateLogin")}</p>
          ) : null}
        </>
      ) : installPrompt ? (
        <>
          <p className="auth-page__card-description">{t("auth.register.guide.install.prompt")}</p>
          {nextButton(t("auth.register.guide.install.now"), () => void askToInstall(installPrompt))}
        </>
      ) : menuSteps ? (
        <>
          <ol className="auth-page__guide-steps">
            {menuSteps.map(([Icon, key]) => (
              <li key={key}>
                <span className="auth-page__guide-icon"><Icon aria-hidden="true" size={20} /></span>
                {t(`auth.register.guide.steps.${key}`)}
              </li>
            ))}
          </ol>
          {nextButton(t("auth.register.guide.install.done"), () => goTo("open"))}
        </>
      ) : (
        <>
          <p className="auth-page__card-description">
            {t(`auth.register.guide.install.${target as "openInSafari" | "openInChrome" | "unsupported"}`)}
          </p>
          {target === "unsupported" ? <LoginButton label={t("auth.register.guide.install.unsupportedLogin")} /> : null}
        </>
      )}
    </AuthPageShell>
  );
}
