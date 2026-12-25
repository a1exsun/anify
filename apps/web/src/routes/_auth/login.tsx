import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import React, { type ChangeEvent, type FormEvent } from "react";

import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import { useAppI18n } from "@/i18n/useAppI18n";
import { isSafeOAuthReturnPath } from "../../../server/anify-oauth";
import {
  applyPasswordResetCode,
  getAccountErrorCode,
  loginWithApple,
  loginWithGoogle,
  loginWithPassword,
  registerWithPassword,
  requestPasswordReset,
  verifyPasswordResetToken,
} from "@/lib/account";

type LoginRouteSearch = {
  oauthCallback?: string;
  oobCode?: string;
  recover?: "true";
};

type LoginProvider = "google" | "apple";
type SocialProvider = LoginProvider | "x";

const SOCIAL_PROVIDER_LOGO_SRC: Record<SocialProvider, string> = {
  apple: "/assets/icons/brands/icons8-apple-logo.svg",
  google: "/assets/icons/brands/icons8-google.svg",
  x: "/assets/icons/brands/icons8-x-logo.svg",
};

function AuthProviderLogo({ provider }: { provider: SocialProvider }) {
  return (
    <span aria-hidden="true" className="auth-page__provider-logo">
      <img
        alt=""
        className="auth-page__provider-logo-image"
        draggable={false}
        src={SOCIAL_PROVIDER_LOGO_SRC[provider]}
      />
    </span>
  );
}

const auxiliaryStrongStyle: React.CSSProperties = {
  color: "#fff8f1",
  fontWeight: 650,
};

export const Route = createFileRoute("/_auth/login")({
  component: Login,
  validateSearch: (search: Record<string, unknown>): LoginRouteSearch => ({
    oauthCallback:
      typeof search.oauthCallback === "string" && isSafeOAuthReturnPath(search.oauthCallback)
        ? search.oauthCallback
        : undefined,
    oobCode: typeof search.oobCode === "string" ? search.oobCode : undefined,
    recover: search.recover === "true" || search.recover === "1" ? "true" : undefined,
  }),
});

type AuthMode = "login" | "register";
type SignInMethod = "password" | LoginProvider;

interface AuthEntryPageProps {
  mode?: AuthMode;
  loginSearch?: LoginRouteSearch;
}

function Login() {
  const search = Route.useSearch();
  return <AuthEntryPage loginSearch={search} />;
}

export function AuthEntryPage({ mode = "login", loginSearch }: AuthEntryPageProps) {
  const navigate = useNavigate();
  const { language, setLanguage, t } = useAppI18n();
  const loginEmailFieldId = React.useId();
  const loginPasswordFieldId = React.useId();
  const loginErrorId = React.useId();
  const registerEmailFieldId = React.useId();
  const registerPasswordFieldId = React.useId();
  const registerFeedbackId = React.useId();
  const forgotPasswordEmailFieldId = React.useId();
  const forgotPasswordFeedbackId = React.useId();
  const resetPasswordFieldId = React.useId();
  const resetConfirmPasswordFieldId = React.useId();
  const resetFeedbackId = React.useId();
  const [loginForm, setLoginForm] = React.useState({
    email: "",
    password: "",
  });
  const [registerForm, setRegisterForm] = React.useState({
    email: "",
    password: "",
  });
  const [resetForm, setResetForm] = React.useState({
    confirmPassword: "",
    newPassword: "",
  });
  const [loginError, setLoginError] = React.useState<string | null>(null);
  const [registerError, setRegisterError] = React.useState<string | null>(null);
  const [registerSuccess, setRegisterSuccess] = React.useState<string | null>(null);
  const [forgotPasswordEmail, setForgotPasswordEmail] = React.useState("");
  const [forgotPasswordError, setForgotPasswordError] = React.useState<string | null>(null);
  const [forgotPasswordSuccess, setForgotPasswordSuccess] = React.useState<string | null>(null);
  const [resetEmail, setResetEmail] = React.useState("");
  const [resetError, setResetError] = React.useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = React.useState<string | null>(null);
  const [pendingMethod, setPendingMethod] = React.useState<SignInMethod | null>(null);
  const [isRegisterSending, setIsRegisterSending] = React.useState(false);
  const [isForgotPasswordSending, setIsForgotPasswordSending] = React.useState(false);
  const [isResetSubmitting, setIsResetSubmitting] = React.useState(false);
  const [isResetVerifying, setIsResetVerifying] = React.useState(false);
  const [countdown, setCountdown] = React.useState<number | null>(null);
  const oobCode = loginSearch?.oobCode?.trim() ?? "";
  const isPasswordResetView = oobCode.length > 0;
  const isLoginMode = mode === "login";
  const showForgotPasswordPanel = isLoginMode && !isPasswordResetView && loginSearch?.recover === "true";
  const isLoginSubmitting = pendingMethod !== null;
  const hasLoginError = loginError !== null;
  const hasRegisterFeedback = registerError !== null || registerSuccess !== null;
  const hasForgotPasswordFeedback = forgotPasswordError !== null || forgotPasswordSuccess !== null;
  const hasResetFeedback = resetError !== null || resetSuccess !== null;
  const isResetLinkInvalid = isPasswordResetView && !isResetVerifying && resetError !== null && resetSuccess === null && !resetEmail;
  const oauthCallback = loginSearch?.oauthCallback;

  React.useEffect(() => {
    if (!showForgotPasswordPanel) {
      return;
    }

    setForgotPasswordEmail((prev) => prev || loginForm.email.trim());
  }, [showForgotPasswordPanel, loginForm.email]);

  React.useEffect(() => {
    if (!isPasswordResetView) {
      setIsResetVerifying(false);
      setResetEmail("");
      setResetError(null);
      setResetSuccess(null);
      setCountdown(null);
      setResetForm({
        confirmPassword: "",
        newPassword: "",
      });
      return;
    }

    let cancelled = false;

    setIsResetVerifying(true);
    setResetEmail("");
    setResetError(null);
    setResetSuccess(null);
    setCountdown(null);
    setResetForm({
      confirmPassword: "",
      newPassword: "",
    });

    void verifyPasswordResetToken(oobCode)
      .then((emailFromLink) => {
        if (cancelled) {
          return;
        }

        setResetEmail(emailFromLink);
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }

        console.error("Verify reset code error:", error);
        setResetError(t("auth.forgotPasswordReset.errors.invalidOrExpiredLink"));
      })
      .finally(() => {
        if (cancelled) {
          return;
        }

        setIsResetVerifying(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isPasswordResetView, oobCode, t]);

  React.useEffect(() => {
    if (countdown === null) {
      return;
    }

    if (countdown <= 0) {
      void navigate({ search: {}, to: "/login" });
      return;
    }

    const timer = window.setTimeout(() => {
      setCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [countdown, navigate]);

  const handleLoginChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setLoginForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleRegisterChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setRegisterForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleForgotPasswordChange = (event: ChangeEvent<HTMLInputElement>) => {
    setForgotPasswordEmail(event.target.value);
  };

  const handleResetChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setResetForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleLoginSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setLoginError(null);

    const email = loginForm.email.trim();
    const password = loginForm.password.trim();

    if (!email || !password) {
      setLoginError(t("auth.login.errors.missingEmailOrPassword"));
      return;
    }

    try {
      setPendingMethod("password");
      await loginWithPassword(email, password);
      completeSuccessfulLogin();
    } catch (error) {
      const code = getAccountErrorCode(error);
      let message = t("auth.login.errors.loginFailed");

      if (code === "email-unverified") {
        message = t("auth.login.errors.verifyEmailFirst");
      } else if (code === "user-not-found") {
        message = t("auth.login.errors.noAccountFound");
      } else if (code === "invalid-credentials") {
        message = t("auth.login.errors.wrongPassword");
      } else if (code === "rate-limited") {
        message = t("auth.login.errors.tooManyRequests");
      }

      console.error("Email sign-in error:", error);
      setLoginError(message);
    } finally {
      setPendingMethod(null);
    }
  };

  const handleProviderSignIn = async (
    method: Exclude<SignInMethod, "password">,
    signIn: () => Promise<unknown>,
    fallbackMessage: string,
  ) => {
    setLoginError(null);

    try {
      setPendingMethod(method);
      await signIn();
      completeSuccessfulLogin();
    } catch (error) {
      const code = getAccountErrorCode(error);
      const message = code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request"
        ? t("auth.login.canceled")
        : fallbackMessage;

      console.error(`${method} sign-in error:`, error);
      setLoginError(message);
    } finally {
      setPendingMethod(null);
    }
  };

  const handleRegisterSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setRegisterError(null);
    setRegisterSuccess(null);

    const email = registerForm.email.trim();
    const password = registerForm.password.trim();

    if (!email || !password) {
      setRegisterError(t("auth.register.errors.missingEmailOrPassword"));
      return;
    }

    try {
      setIsRegisterSending(true);
      await registerWithPassword(email, password);
      setRegisterSuccess(t("auth.register.success", { email }));
    } catch (error) {
      const code = getAccountErrorCode(error);
      let message = t("auth.register.errors.failed");

      if (code === "email-in-use") {
        message = t("auth.register.errors.emailInUse");
      } else if (code === "invalid-email") {
        message = t("auth.register.errors.invalidEmail");
      } else if (code === "weak-password") {
        message = t("auth.register.errors.weakPassword");
      }

      console.error("Register error:", error);
      setRegisterError(message);
    } finally {
      setIsRegisterSending(false);
    }
  };

  const handleForgotPasswordSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setForgotPasswordError(null);
    setForgotPasswordSuccess(null);

    const email = forgotPasswordEmail.trim();

    if (!email) {
      setForgotPasswordError(t("auth.forgotPassword.errors.missingEmail"));
      return;
    }

    try {
      setIsForgotPasswordSending(true);
      await requestPasswordReset(email, `${window.location.origin}/login`);
      setForgotPasswordEmail(email);
      setForgotPasswordSuccess(t("auth.forgotPassword.success", { email }));
    } catch (error) {
      const code = getAccountErrorCode(error);
      let message = t("auth.forgotPassword.errors.failed");

      if (code === "user-not-found") {
        message = t("auth.forgotPassword.errors.noAccountFound");
      } else if (code === "invalid-email") {
        message = t("auth.forgotPassword.errors.invalidEmail");
      }

      console.error("Reset email error:", error);
      setForgotPasswordError(message);
    } finally {
      setIsForgotPasswordSending(false);
    }
  };

  const handleResetSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setResetError(null);
    setResetSuccess(null);

    if (resetForm.newPassword.length < 6) {
      setResetError(t("auth.forgotPasswordReset.errors.passwordTooShort"));
      return;
    }

    if (resetForm.newPassword !== resetForm.confirmPassword) {
      setResetError(t("auth.forgotPasswordReset.errors.passwordsDoNotMatch"));
      return;
    }

    if (!oobCode) {
      setResetError(t("auth.forgotPasswordReset.errors.missingCode"));
      return;
    }

    try {
      setIsResetSubmitting(true);
      await applyPasswordResetCode(oobCode, resetForm.newPassword);
      setResetSuccess(t("auth.forgotPasswordReset.resetSuccess"));
      setCountdown(3);
    } catch (error) {
      const code = getAccountErrorCode(error);
      const message =
        code === "invalid-oob-code" || code === "expired-oob-code"
          ? t("auth.forgotPasswordReset.errors.invalidOrExpiredLink")
          : code === "weak-password"
            ? t("auth.forgotPasswordReset.errors.passwordTooShort")
            : t("auth.forgotPasswordReset.errors.failed");

      console.error("Confirm reset error:", error);
      setResetError(message);
    } finally {
      setIsResetSubmitting(false);
    }
  };

  const handleLanguageChange = (nextLanguage: "en" | "zh") => {
    if (nextLanguage === language) {
      return;
    }

    void setLanguage(nextLanguage);
  };

  const completeSuccessfulLogin = () => {
    if (oauthCallback) {
      window.location.assign(oauthCallback);
      return;
    }
    navigate({ to: "/" });
  };

  return (
    <AuthPageShell
      cardDescription={isPasswordResetView || showForgotPasswordPanel ? undefined : isLoginMode ? t("auth.login.subtitle") : undefined}
      cardEyebrow={isPasswordResetView ? t("auth.forgotPasswordReset.title") : showForgotPasswordPanel ? t("auth.forgotPassword.title") : isLoginMode ? t("auth.login.signIn") : t("auth.register.title")}
      footer={isPasswordResetView || showForgotPasswordPanel ? (
        <p>
          {t("auth.forgotPassword.backTo")}{" "}
          <Link className="auth-page__inline-link" search={{}} to="/login">
            {t("auth.forgotPassword.signIn")}
          </Link>
        </p>
      ) : isLoginMode ? (
        <p>
          {t("auth.login.noAccount")}{" "}
          <Link className="auth-page__inline-link auth-page__footer-link" to="/register">
            {t("auth.login.createOne")}
          </Link>
        </p>
      ) : (
        <p>
          {t("auth.register.alreadyHaveAccount")}{" "}
          <Link className="auth-page__inline-link auth-page__footer-link" search={{}} to="/login">
            {t("auth.register.signIn")}
          </Link>
        </p>
      )}
      topAccessory={(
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
              {t("common.language.en")}
            </button>
            <button
              type="button"
              className={`auth-page__language-option${language === "zh" ? " auth-page__language-option--active" : ""}`}
              onClick={() => handleLanguageChange("zh")}
            >
              {t("common.language.zh")}
            </button>
          </div>
        </LiquidGlass>
      )}
    >
      {isPasswordResetView ? (
        isResetVerifying ? (
          <div className="auth-page__form-block">
            <p className="auth-page__card-description">{t("auth.forgotPasswordReset.checkingResetLink")}</p>
          </div>
        ) : isResetLinkInvalid ? (
          <div className="auth-page__form-block">
            <p aria-live="polite" className="auth-page__feedback auth-page__feedback--error">
              {resetError}
            </p>
            <p className="auth-page__card-description">
              <Link className="auth-page__inline-link" search={{ recover: "true" }} to="/login">
                {t("auth.forgotPasswordReset.forgotPassword")}
              </Link>
            </p>
          </div>
        ) : (
          <form aria-busy={isResetSubmitting} className="auth-page__form" noValidate onSubmit={handleResetSubmit}>
            {resetEmail ? (
              <p className="auth-page__card-description">
                {t("auth.forgotPasswordReset.forEmail")} <strong style={auxiliaryStrongStyle}>{resetEmail}</strong>
              </p>
            ) : null}

            <div className="auth-page__field">
              <input
                aria-describedby={hasResetFeedback ? resetFeedbackId : undefined}
                aria-label={t("auth.forgotPasswordReset.newPassword")}
                aria-invalid={resetError !== null}
                autoComplete="new-password"
                className="auth-page__input"
                disabled={isResetSubmitting}
                id={resetPasswordFieldId}
                name="newPassword"
                onChange={handleResetChange}
                placeholder={t("auth.forgotPasswordReset.newPasswordPlaceholder")}
                required
                type="password"
                value={resetForm.newPassword}
              />
            </div>

            <div className="auth-page__field">
              <input
                aria-describedby={hasResetFeedback ? resetFeedbackId : undefined}
                aria-label={t("auth.forgotPasswordReset.confirmPassword")}
                aria-invalid={resetError !== null}
                autoComplete="new-password"
                className="auth-page__input"
                disabled={isResetSubmitting}
                id={resetConfirmPasswordFieldId}
                name="confirmPassword"
                onChange={handleResetChange}
                placeholder={t("auth.forgotPasswordReset.confirmPasswordPlaceholder")}
                required
                type="password"
                value={resetForm.confirmPassword}
              />
            </div>

            {resetError ? (
              <p aria-live="polite" className="auth-page__feedback auth-page__feedback--error" id={resetFeedbackId}>
                {resetError}
              </p>
            ) : null}
            {resetSuccess ? (
              <p aria-live="polite" className="auth-page__feedback auth-page__feedback--success" id={resetFeedbackId}>
                {resetSuccess}
                {countdown !== null && countdown > 0 ? ` ${t("auth.forgotPasswordReset.returningIn", { seconds: countdown })}` : ""}
              </p>
            ) : null}

            <button className="auth-page__submit-shell auth-page__liquid-button-shell" disabled={isResetSubmitting} type="submit">
              <LiquidGlass
                backgroundColor="rgba(232, 204, 166, 0.35)"
                blurAmount={14}
                className="auth-page__liquid-surface"
                cornerRadius={18}
                fullWidth
                fullWidthContentLayout="stretch"
                padding="0"
              >
                <span className="auth-page__submit-button">
                  {isResetSubmitting ? t("auth.forgotPasswordReset.saving") : t("auth.forgotPasswordReset.resetPassword")}
                </span>
              </LiquidGlass>
            </button>
          </form>
        )
      ) : showForgotPasswordPanel ? (
        <form aria-busy={isForgotPasswordSending} className="auth-page__form" noValidate onSubmit={handleForgotPasswordSubmit}>
          <div className="auth-page__field">
            <input
              aria-describedby={hasForgotPasswordFeedback ? forgotPasswordFeedbackId : undefined}
              aria-label={t("auth.forgotPassword.email")}
              aria-invalid={forgotPasswordError !== null}
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect="off"
              className="auth-page__input"
              disabled={isForgotPasswordSending}
              id={forgotPasswordEmailFieldId}
              inputMode="email"
              name="email"
              onChange={handleForgotPasswordChange}
              placeholder={t("auth.forgotPassword.emailPlaceholder")}
              required
              spellCheck={false}
              type="email"
              value={forgotPasswordEmail}
            />
          </div>

          {forgotPasswordError ? (
            <p aria-live="polite" className="auth-page__feedback auth-page__feedback--error" id={forgotPasswordFeedbackId}>
              {forgotPasswordError}
            </p>
          ) : null}
          {forgotPasswordSuccess ? (
            <p aria-live="polite" className="auth-page__feedback auth-page__feedback--success" id={forgotPasswordFeedbackId}>
              {forgotPasswordSuccess}
            </p>
          ) : null}

          <button
            className="auth-page__submit-shell auth-page__liquid-button-shell"
            disabled={isForgotPasswordSending}
            type="submit"
          >
            <LiquidGlass
              backgroundColor="rgba(232, 204, 166, 0.35)"
              blurAmount={14}
              className="auth-page__liquid-surface"
              cornerRadius={18}
              fullWidth
              fullWidthContentLayout="stretch"
              padding="0"
            >
              <span className="auth-page__submit-button">
                {isForgotPasswordSending ? t("auth.forgotPassword.sending") : t("auth.forgotPassword.sendResetEmail")}
              </span>
            </LiquidGlass>
          </button>
        </form>
      ) : isLoginMode ? (
        <form aria-busy={isLoginSubmitting} className="auth-page__form" noValidate onSubmit={handleLoginSubmit}>
          <div className="auth-page__field">
            <input
              aria-describedby={hasLoginError ? loginErrorId : undefined}
              aria-label={t("auth.login.email")}
              aria-invalid={hasLoginError}
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect="off"
              className="auth-page__input"
              disabled={isLoginSubmitting}
              enterKeyHint="next"
              id={loginEmailFieldId}
              inputMode="email"
              name="email"
              onChange={handleLoginChange}
              placeholder={t("auth.login.emailPlaceholder")}
              required
              spellCheck={false}
              type="email"
              value={loginForm.email}
            />
          </div>

          <div className="auth-page__field">
            <input
              aria-describedby={hasLoginError ? loginErrorId : undefined}
              aria-label={t("auth.login.password")}
              aria-invalid={hasLoginError}
              autoComplete="current-password"
              className="auth-page__input"
              disabled={isLoginSubmitting}
              enterKeyHint="go"
              id={loginPasswordFieldId}
              name="password"
              onChange={handleLoginChange}
              placeholder={t("auth.login.passwordPlaceholder")}
              required
              type="password"
              value={loginForm.password}
            />
          </div>

          {loginError ? (
            <p aria-live="polite" className="auth-page__feedback auth-page__feedback--error" id={loginErrorId}>
              {loginError}
            </p>
          ) : null}

          <Link className="auth-page__inline-link auth-page__inline-link--muted" search={{ recover: "true" }} to="/login">
            {t("auth.login.forgotPassword")}
          </Link>

          <button className="auth-page__submit-shell auth-page__liquid-button-shell" disabled={isLoginSubmitting} type="submit">
            <LiquidGlass
              backgroundColor="rgba(232, 204, 166, 0.35)"
              blurAmount={14}
              className="auth-page__liquid-surface"
              cornerRadius={18}
              fullWidth
              fullWidthContentLayout="stretch"
              padding="0"
            >
              <span className="auth-page__submit-button">
                {pendingMethod === "password" ? t("auth.login.signingIn") : t("auth.login.signIn")}
              </span>
            </LiquidGlass>
          </button>

          <div className="auth-page__provider-actions">
            <button
              className="auth-page__provider-button-shell auth-page__liquid-button-shell"
              aria-label={pendingMethod === "google" ? t("auth.login.signingIn") : t("auth.login.continueWithGoogle")}
              aria-busy={pendingMethod === "google"}
              disabled={isLoginSubmitting}
              onClick={() => handleProviderSignIn("google", loginWithGoogle, t("auth.login.errors.googleFailed"))}
              title={t("auth.login.continueWithGoogle")}
              type="button"
            >
              <LiquidGlass
                backgroundColor="rgba(255, 255, 255, 0.12)"
                blurAmount={14}
                className="auth-page__liquid-surface"
                cornerRadius={18}
                fullWidth
                fullWidthContentLayout="stretch"
                padding="0"
              >
                <span className="auth-page__provider-icon-button">
                  <AuthProviderLogo provider="google" />
                </span>
              </LiquidGlass>
            </button>

            <button
              className="auth-page__provider-button-shell auth-page__liquid-button-shell"
              aria-label={pendingMethod === "apple" ? t("auth.login.signingIn") : t("auth.login.continueWithApple")}
              aria-busy={pendingMethod === "apple"}
              disabled={isLoginSubmitting}
              onClick={() => handleProviderSignIn("apple", loginWithApple, t("auth.login.errors.appleFailed"))}
              title={t("auth.login.continueWithApple")}
              type="button"
            >
              <LiquidGlass
                backgroundColor="rgba(255, 255, 255, 0.12)"
                blurAmount={14}
                className="auth-page__liquid-surface"
                cornerRadius={18}
                fullWidth
                fullWidthContentLayout="stretch"
                padding="0"
              >
                <span className="auth-page__provider-icon-button">
                  <AuthProviderLogo provider="apple" />
                </span>
              </LiquidGlass>
            </button>

            <button
              aria-label="X"
              className="auth-page__provider-button-shell auth-page__liquid-button-shell"
              disabled
              title="X"
              type="button"
            >
              <LiquidGlass
                backgroundColor="rgba(255, 255, 255, 0.12)"
                blurAmount={14}
                className="auth-page__liquid-surface"
                cornerRadius={18}
                fullWidth
                fullWidthContentLayout="stretch"
                padding="0"
              >
                <span className="auth-page__provider-icon-button">
                  <AuthProviderLogo provider="x" />
                </span>
              </LiquidGlass>
            </button>
          </div>
        </form>
      ) : (
        <form aria-busy={isRegisterSending} className="auth-page__form" noValidate onSubmit={handleRegisterSubmit}>
          <div className="auth-page__field">
            <input
              aria-describedby={hasRegisterFeedback ? registerFeedbackId : undefined}
              aria-label={t("auth.register.email")}
              aria-invalid={registerError !== null}
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect="off"
              className="auth-page__input"
              disabled={isRegisterSending}
              id={registerEmailFieldId}
              inputMode="email"
              name="email"
              onChange={handleRegisterChange}
              placeholder={t("auth.register.emailPlaceholder")}
              required
              spellCheck={false}
              type="email"
              value={registerForm.email}
            />
          </div>

          <div className="auth-page__field">
            <input
              aria-describedby={hasRegisterFeedback ? registerFeedbackId : undefined}
              aria-label={t("auth.register.password")}
              aria-invalid={registerError !== null}
              autoComplete="new-password"
              className="auth-page__input"
              disabled={isRegisterSending}
              id={registerPasswordFieldId}
              name="password"
              onChange={handleRegisterChange}
              placeholder={t("auth.register.passwordPlaceholder")}
              required
              type="password"
              value={registerForm.password}
            />
          </div>

          {registerError ? (
            <p aria-live="polite" className="auth-page__feedback auth-page__feedback--error" id={registerFeedbackId}>
              {registerError}
            </p>
          ) : null}
          {registerSuccess ? (
            <p aria-live="polite" className="auth-page__feedback auth-page__feedback--success" id={registerFeedbackId}>
              {registerSuccess}
            </p>
          ) : null}

          <button className="auth-page__submit-shell auth-page__liquid-button-shell" disabled={isRegisterSending} type="submit">
            <LiquidGlass
              backgroundColor="rgba(232, 204, 166, 0.35)"
              blurAmount={14}
              className="auth-page__liquid-surface"
              cornerRadius={18}
              fullWidth
              fullWidthContentLayout="stretch"
              padding="0"
            >
              <span className="auth-page__submit-button">
                {isRegisterSending ? t("auth.register.sending") : t("auth.register.sendVerificationEmail")}
              </span>
            </LiquidGlass>
          </button>
        </form>
      )}
    </AuthPageShell>
  );
}
