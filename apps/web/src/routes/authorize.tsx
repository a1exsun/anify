import { createFileRoute, Link } from "@tanstack/react-router";
import { onAuthStateChanged, type User as FirebaseUser } from "firebase/auth";
import * as React from "react";

import { auth } from "@/firebase";
import { useAppI18n } from "@/i18n/useAppI18n";
import {
  buildOAuthReturnPath,
  isAllowedOAuthRedirectUri,
} from "../../server/anify-oauth";

type AuthorizeFailure = "emailUnverified" | "unavailable" | "failed";

/** What to tell the player for the error codes of the authorization endpoint. */
const FAILURES: Record<string, AuthorizeFailure> = { access_denied: "emailUnverified", temporarily_unavailable: "unavailable" };

class AuthorizeError extends Error {
  readonly failure: AuthorizeFailure;

  constructor(failure: AuthorizeFailure, message: string) {
    super(message);
    this.failure = failure;
  }
}

type AuthorizeStatus = "checking" | "login-required" | "authorizing" | "failed";

type AuthorizeSearch = {
  clientId?: string;
  codeChallenge?: string;
  codeChallengeMethod?: string;
  redirectUri?: string;
  resource?: string;
  responseType?: string;
  scope?: string;
  state?: string;
};

export const Route = createFileRoute("/authorize")({
  component: AuthorizePage,
  validateSearch: (search: Record<string, unknown>): AuthorizeSearch => ({
    clientId: typeof search.client_id === "string" ? search.client_id : undefined,
    codeChallenge: typeof search.code_challenge === "string" ? search.code_challenge : undefined,
    codeChallengeMethod: typeof search.code_challenge_method === "string" ? search.code_challenge_method : undefined,
    redirectUri: typeof search.redirect_uri === "string" ? search.redirect_uri : undefined,
    resource: typeof search.resource === "string" ? search.resource : undefined,
    responseType: typeof search.response_type === "string" ? search.response_type : undefined,
    scope: typeof search.scope === "string" ? search.scope : undefined,
    state: typeof search.state === "string" ? search.state : undefined,
  }),
});

function AuthorizePage() {
  const { t, language } = useAppI18n();
  const search = Route.useSearch();
  const [status, setStatus] = React.useState<AuthorizeStatus>("checking");
  const [message, setMessage] = React.useState(() => t("authorize.checking"));
  const didAuthorizeRef = React.useRef(false);
  const returnPath = buildOAuthReturnPath({
    client_id: search.clientId,
    code_challenge: search.codeChallenge,
    code_challenge_method: search.codeChallengeMethod,
    redirect_uri: search.redirectUri,
    resource: search.resource,
    response_type: search.responseType,
    scope: search.scope,
    state: search.state,
  });
  const redirectUri = search.redirectUri?.trim() ?? "";
  const canAuthorize = Boolean(
    search.responseType === "code" &&
    redirectUri.length > 0 &&
    isAllowedOAuthRedirectUri(redirectUri) &&
    search.clientId?.trim(),
  );

  React.useEffect(() => {
    didAuthorizeRef.current = false;

    if (!canAuthorize) {
      setStatus("failed");
      setMessage(t("authorize.invalid"));
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setStatus("login-required");
        setMessage(t("authorize.loginRequired"));
        return;
      }

      if (didAuthorizeRef.current) {
        return;
      }
      didAuthorizeRef.current = true;
      setStatus("authorizing");
      setMessage(t("authorize.authorizing"));
      void completeAuthorization(user).catch((error: unknown) => {
        didAuthorizeRef.current = false;
        setStatus("failed");
        console.error("[authorize]", error);
        setMessage(t(`authorize.error.${error instanceof AuthorizeError ? error.failure : "failed"}`));
      });
    });

    return () => unsubscribe();
  }, [canAuthorize, t]);

  return (
    <main lang={language} style={pageStyle}>
      <section style={panelStyle}>
        <p style={eyebrowStyle}>Anify OAuth</p>
        <h1 style={titleStyle}>{t("authorize.title")}</h1>
        <p aria-live="polite" style={messageStyle}>{message}</p>
        {status === "login-required" ? (
          <Link search={{ oauthCallback: returnPath }} style={buttonStyle} to="/login">
            {t("authorize.signIn")}
          </Link>
        ) : null}
        {status === "failed" ? (
          <p style={hintStyle}>{t("authorize.restart")}</p>
        ) : null}
      </section>
    </main>
  );
}

async function completeAuthorization(user: FirebaseUser): Promise<void> {
  if (!user.emailVerified) {
    throw new AuthorizeError("emailUnverified", "Email verification is required before authorizing Codex.");
  }
  const idToken = await user.getIdToken(true);
  const endpoint = new URL("/oauth/authorize/complete", window.location.origin);
  endpoint.search = window.location.search;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      authorization: `Bearer ${idToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ refreshToken: user.refreshToken }),
  });
  const payload = await response.json().catch(() => null) as {
    error?: unknown;
    error_description?: unknown;
    redirectTo?: unknown;
  } | null;
  if (!response.ok || typeof payload?.redirectTo !== "string") {
    throw new AuthorizeError(
      FAILURES[String(payload?.error)] ?? "failed",
      typeof payload?.error_description === "string"
        ? payload.error_description
        : "Failed to authorize Codex with Anify.",
    );
  }
  window.location.assign(payload.redirectTo);
}

const pageStyle: React.CSSProperties = {
  alignItems: "center",
  background: "#0b1016",
  color: "#f6f3ee",
  display: "flex",
  minHeight: "100vh",
  justifyContent: "center",
  padding: "24px",
};

const panelStyle: React.CSSProperties = {
  background: "rgba(255, 255, 255, 0.08)",
  border: "1px solid rgba(255, 255, 255, 0.14)",
  borderRadius: 8,
  maxWidth: 420,
  padding: 24,
  width: "100%",
};

const eyebrowStyle: React.CSSProperties = {
  color: "#98f5d0",
  fontSize: "var(--text-base)",
  margin: "0 0 8px",
};

const titleStyle: React.CSSProperties = {
  fontSize: 28,
  lineHeight: 1.1,
  margin: "0 0 12px",
};

const messageStyle: React.CSSProperties = {
  color: "#d8d4cb",
  fontSize: "var(--text-base)",
  lineHeight: 1.5,
  margin: "0 0 20px",
};

const buttonStyle: React.CSSProperties = {
  background: "#f6f3ee",
  borderRadius: 6,
  color: "#111820",
  display: "inline-flex",
  fontWeight: 700,
  padding: "10px 14px",
  textDecoration: "none",
};

const hintStyle: React.CSSProperties = {
  color: "#a8b2bd",
  fontSize: "var(--text-base)",
  lineHeight: 1.45,
  margin: 0,
};
