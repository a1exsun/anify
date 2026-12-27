import { createFileRoute, Link } from "@tanstack/react-router";
import { onAuthStateChanged, type User as FirebaseUser } from "firebase/auth";
import { BookOpen, Box, CalendarClock, ImagePlus, Send, Swords } from "lucide-react";
import * as React from "react";

import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { GuideButtonFace } from "@/components/auth/InstallGuide";
import { auth } from "@/firebase";
import { useAppI18n } from "@/i18n/useAppI18n";
import {
  buildOAuthReturnPath,
  isAllowedOAuthRedirectUri,
  isCloudCallback,
} from "../../server/anify-oauth";

type AuthorizeFailure = "emailUnverified" | "invalid" | "unavailable" | "failed";

/** What a program may do afterwards. A token for one of the two addresses opens nothing else, and one for neither opens both. */
const ADVENTURE_ACCESS = [[BookOpen, "read"], [Swords, "play"], [ImagePlus, "media"]] as const;
const MODULE_ACCESS = [[Box, "build"], [Send, "submit"]] as const;
const DURATION = [CalendarClock, "duration"] as const;

/** What to tell the player for the error codes of the authorization endpoint. */
const FAILURES: Record<string, AuthorizeFailure> = {
  access_denied: "emailUnverified", invalid_request: "invalid", temporarily_unavailable: "unavailable",
};

class AuthorizeError extends Error {
  readonly failure: AuthorizeFailure;

  constructor(failure: AuthorizeFailure, message: string) {
    super(message);
    this.failure = failure;
  }
}

type AuthorizeState =
  | { status: "checking" | "login-required" | "authorizing" }
  | { status: "consent"; clientName: string; user: FirebaseUser }
  | { status: "failed"; failure: AuthorizeFailure };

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
  const [state, setState] = React.useState<AuthorizeState>({ status: "checking" });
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
    // Another site must not lay this page under a button of its own.
    window.top === window &&
    search.responseType === "code" &&
    redirectUri.length > 0 &&
    isAllowedOAuthRedirectUri(redirectUri) &&
    search.clientId?.trim(),
  );

  const fail = React.useCallback((error: unknown) => {
    console.error("[authorize]", error);
    setState({ status: "failed", failure: error instanceof AuthorizeError ? error.failure : "failed" });
  }, []);

  React.useEffect(() => {
    if (!canAuthorize) {
      setState({ status: "failed", failure: "invalid" });
      return;
    }

    let current: FirebaseUser | null = null;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      current = user;
      if (!user) {
        setState({ status: "login-required" });
        return;
      }
      if (!user.emailVerified) {
        setState({ status: "failed", failure: "emailUnverified" });
        return;
      }
      setState({ status: "checking" });
      loadClientName().then(
        (clientName) => { if (current === user) setState({ status: "consent", clientName, user }); },
        (error: unknown) => { if (current === user) fail(error); },
      );
    });

    return () => {
      current = null;
      unsubscribe();
    };
  }, [canAuthorize, fail]);

  const allow = (user: FirebaseUser) => {
    setState({ status: "authorizing" });
    completeAuthorization(user).catch(fail);
  };

  return (
    <div lang={language}>
      <AuthPageShell cardEyebrow={t("authorize.title")}>
        {state.status === "consent" ? (
          <>
            <p className="auth-page__card-description [overflow-wrap:anywhere]">
              {t("authorize.request", { name: state.clientName, email: state.user.email })}
            </p>
            <ul className="auth-page__guide-steps">
              {accessTo(search.resource).map(([Icon, key]) => (
                <li key={key}>
                  <span className="auth-page__guide-icon"><Icon aria-hidden="true" size={20} /></span>
                  {t(`authorize.access.${key}`)}
                </li>
              ))}
            </ul>
            <p className="auth-page__card-description [overflow-wrap:anywhere]">
              {t(isCloudCallback(redirectUri) ? "authorize.website" : "authorize.destination")}
              <br />
              <strong>{addressOf(redirectUri)}</strong>
            </p>
            <p className="auth-page__card-description">{t("authorize.warning")}</p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                className="auth-page__liquid-button-shell"
                onClick={() => window.location.assign(refusalUrl(redirectUri, search.state))}
                type="button"
              >
                <GuideButtonFace quiet>{t("authorize.cancel")}</GuideButtonFace>
              </button>
              <button className="auth-page__liquid-button-shell" onClick={() => allow(state.user)} type="button">
                <GuideButtonFace>{t("authorize.allow")}</GuideButtonFace>
              </button>
            </div>
          </>
        ) : (
          <p aria-live="polite" className="auth-page__card-description">
            {state.status === "failed" ? t(`authorize.error.${state.failure}`)
              : state.status === "login-required" ? t("authorize.loginRequired")
              : t(`authorize.${state.status}`)}
          </p>
        )}
        {state.status === "login-required" ? (
          <Link className="auth-page__liquid-button-shell" search={{ oauthCallback: returnPath }} to="/login">
            <GuideButtonFace>{t("authorize.signIn")}</GuideButtonFace>
          </Link>
        ) : null}
        {state.status === "failed" ? (
          <p className="auth-page__card-description">{t("authorize.restart")}</p>
        ) : null}
      </AuthPageShell>
    </div>
  );
}

function accessTo(resource = "") {
  const path = URL.canParse(resource) ? new URL(resource).pathname : "";
  return [...(path === "/studio/mcp" ? [] : ADVENTURE_ACCESS), ...(path === "/mcp" ? [] : MODULE_ACCESS), DURATION];
}

function addressOf(redirectUri: string): string {
  const { hostname, origin, pathname } = new URL(redirectUri);
  return isCloudCallback(redirectUri) ? hostname : origin + pathname;
}

/** Tells the waiting program that the player said no. */
function refusalUrl(redirectUri: string, state: string | undefined): string {
  const url = new URL(redirectUri);
  url.searchParams.set("error", "access_denied");
  if (state) url.searchParams.set("state", state);
  return url.toString();
}

async function requestAuthorization(path: string, key: string, init?: RequestInit): Promise<string> {
  const endpoint = new URL(path, window.location.origin);
  endpoint.search = window.location.search;
  const response = await fetch(endpoint, init);
  const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
  const value = payload?.[key];
  if (!response.ok || typeof value !== "string") {
    throw new AuthorizeError(
      FAILURES[String(payload?.error)] ?? "failed",
      typeof payload?.error_description === "string" ? payload.error_description : `${path} answered ${response.status}.`,
    );
  }
  return value;
}

const loadClientName = () => requestAuthorization("/oauth/authorize/client", "name");

async function completeAuthorization(user: FirebaseUser): Promise<void> {
  const idToken = await user.getIdToken(true);
  window.location.assign(await requestAuthorization("/oauth/authorize/complete", "redirectTo", {
    method: "POST",
    headers: {
      authorization: `Bearer ${idToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ refreshToken: user.refreshToken }),
  }));
}
