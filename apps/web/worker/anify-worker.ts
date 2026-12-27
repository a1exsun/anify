import OAuthProvider, {
  OAuthError,
  getOAuthApi,
  type ClientRegistrationCallbackOptions,
  type ClientRegistrationCallbackResult,
  type OAuthHelpers,
  type OAuthProviderOptions,
  type TokenExchangeCallbackOptions,
  type TokenExchangeCallbackResult,
} from "@cloudflare/workers-oauth-provider";
import { env, WorkerEntrypoint } from "cloudflare:workers";

import {
  MCP_ACCESS_TOKEN_TTL_SECONDS,
  MCP_REFRESH_TOKEN_TTL_SECONDS,
  MCP_SCOPE,
  FirebaseRefreshError,
  completeAnifyAuthorization,
  describeAnifyClient,
  isAllowedOAuthRedirectUri,
  parseAnifyOAuthProps,
  proxyMcp,
  refreshFirebaseSession,
  unauthenticatedMcpResponse,
  type AnifyOAuthProps,
} from "../server/anify-oauth.ts";

declare global {
  namespace Cloudflare {
    // The generated types leave out the static files and the value that the deployment passes with --var.
    interface Env {
      ASSETS: Fetcher;
      FIREBASE_API_KEY: string;
    }
  }
}

type OAuthEnv = Cloudflare.Env & {
  OAUTH_PROVIDER: OAuthHelpers;
};

class AnifyMcpHandler extends WorkerEntrypoint<OAuthEnv, AnifyOAuthProps> {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return Response.json({ error: "Method not allowed." }, { status: 405 });
    }
    return proxyMcp(request, this.env.ANIFY_ENGINE, this.ctx.props.firebaseIdToken);
  }
}

/** Building rooms. Studio serves its tools at /mcp, like Engine. */
class StudioMcpHandler extends WorkerEntrypoint<OAuthEnv, AnifyOAuthProps> {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return Response.json({ error: "Method not allowed." }, { status: 405 });
    }
    return proxyMcp(new Request(new URL("/mcp", request.url), request), this.env.ANIFY_STUDIO, this.ctx.props.firebaseIdToken);
  }
}

class AnifyDefaultHandler extends WorkerEntrypoint<OAuthEnv> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/codex" || url.pathname.startsWith("/api/codex/")) {
      return proxyCodexShellRequest(request, this.env.CODEX_SHELL);
    }
    // Only what the page for creating needs, not the rest of Studio.
    if (/^\/api\/studio\/drafts(?:\/|$)/u.test(url.pathname)) {
      url.pathname = url.pathname.replace("/api/studio/", "/api/");
      return this.env.ANIFY_STUDIO.fetch(new Request(url, request));
    }
    if (
      url.pathname === "/api"
      || url.pathname.startsWith("/api/")
      || url.pathname === "/r2"
      || url.pathname.startsWith("/r2/")
      || url.pathname === "/health"
    ) {
      return proxyEngineRequest(request, this.env.ANIFY_ENGINE);
    }
    if (url.pathname === "/oauth/authorize/client") {
      return describeAnifyClient(request, this.env.OAUTH_PROVIDER);
    }
    if (url.pathname === "/oauth/authorize/complete") {
      return completeAnifyAuthorization(request, this.env.OAUTH_PROVIDER, this.env.FIREBASE_API_KEY);
    }
    if (url.pathname === "/mcp") {
      return unauthenticatedMcpResponse(request);
    }
    const response = await this.env.ASSETS.fetch(request);
    // A missing file is answered with the app page. The service worker would keep that page as the script for good.
    if (url.pathname.startsWith("/assets/") && response.headers.get("content-type")?.includes("text/html")) {
      await response.body?.cancel();
      return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
    }
    return response;
  }
}

/** The library takes up to 1 MiB and stores most of it. A real registration has about 400 bytes. */
const MAX_REGISTRATION_BYTES = 4096;

async function limitClientRegistration(
  { clientMetadata, request }: ClientRegistrationCallbackOptions,
): Promise<ClientRegistrationCallbackResult | undefined> {
  if (new TextEncoder().encode(JSON.stringify(clientMetadata)).length > MAX_REGISTRATION_BYTES) {
    return { code: "invalid_client_metadata", description: "The registration is too large.", status: 413 };
  }
  // An editor may name an address of its website beside the one on this computer. Those that are not allowed never get an answer.
  if (!(clientMetadata.redirect_uris as string[]).some(isAllowedOAuthRedirectUri)) {
    return { code: "invalid_redirect_uri", description: "None of the redirect URIs is on this computer or belongs to a listed AI.", status: 400 };
  }
  // One customer holds a whole /64 of IPv6 addresses, so only its four groups count. An IPv4 address stays as it is.
  const network = [...(request.headers.get("cf-connecting-ip") ?? "").split("::")[0].split(":"), "", "", ""].slice(0, 4).join(":");
  const { success } = await env.OAUTH_REGISTRATION_LIMIT.limit({ key: network });
  return success ? undefined : {
    code: "temporarily_unavailable",
    description: "Too many registrations from this network. Try again in a minute.",
    status: 429,
  };
}

async function handleTokenExchange(
  options: TokenExchangeCallbackOptions,
): Promise<TokenExchangeCallbackResult | undefined> {
  // A registration expires 90 days after it was written, also while it is in use, so each use writes it again.
  await getOAuthApi(oauthOptions, env as OAuthEnv).updateClient(options.clientId, {}).catch((error: unknown) => {
    console.error("Failed to renew the client registration.", error);
  });

  if (options.grantType !== "refresh_token") {
    return undefined;
  }

  const props = parseAnifyOAuthProps(options.props);
  if (!props) {
    throw new OAuthError("invalid_grant", {
      description: "The Anify OAuth grant is invalid.",
      statusCode: 400,
    });
  }

  try {
    const firebaseSession = await refreshFirebaseSession(props.firebaseRefreshToken, env.FIREBASE_API_KEY);
    return {
      newProps: {
        ...props,
        firebaseIdToken: firebaseSession.idToken,
        firebaseRefreshToken: firebaseSession.refreshToken,
      } satisfies AnifyOAuthProps,
      accessTokenTTL: Math.min(firebaseSession.expiresIn, MCP_ACCESS_TOKEN_TTL_SECONDS),
    };
  } catch (error) {
    if (!(error instanceof FirebaseRefreshError)) {
      throw error;
    }
    throw new OAuthError(error.code, {
      description: error.message,
      statusCode: error.statusCode,
      headers: error.retryAfter ? { "Retry-After": error.retryAfter } : undefined,
    });
  }
}

const oauthOptions: OAuthProviderOptions<OAuthEnv> = {
  apiHandlers: {
    "/mcp": AnifyMcpHandler,
    "/studio/mcp": StudioMcpHandler,
  },
  defaultHandler: AnifyDefaultHandler,
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/token",
  clientRegistrationEndpoint: "/oauth/register",
  clientRegistrationCallback: limitClientRegistration,
  scopesSupported: [MCP_SCOPE],
  allowPlainPKCE: false,
  accessTokenTTL: MCP_ACCESS_TOKEN_TTL_SECONDS,
  refreshTokenTTL: MCP_REFRESH_TOKEN_TTL_SECONDS,
  tokenExchangeCallback: handleTokenExchange,
  resourceMetadata: {
    resource_name: "Anify MCP Server",
    scopes_supported: [MCP_SCOPE],
  },
};

export default new OAuthProvider(oauthOptions);

const CODEX_CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers":
    "authorization, content-type, idempotency-key, mcp-protocol-version, x-anify-operation-id",
  "access-control-max-age": "600",
};

function withCorsHeaders(headers: Headers): Headers {
  for (const [key, value] of Object.entries(CODEX_CORS_HEADERS)) {
    if (!headers.has(key)) headers.set(key, value);
  }
  return headers;
}

async function proxyCodexShellRequest(
  request: Request,
  shell: Env["CODEX_SHELL"],
): Promise<Response> {
  // Short-circuit CORS preflight so the browser permits the real request
  // (which carries Authorization + Content-Type + Idempotency-Key
  // headers — without a 200/204 preflight the browser aborts and surfaces the
  // request as a CORS / 404 Network error).
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CODEX_CORS_HEADERS });
  }

  const upstreamUrl = new URL(request.url);
  upstreamUrl.pathname = upstreamUrl.pathname.replace(/^\/api\/codex/u, "") || "/";
  const upstreamResponse = await shell.fetch(new Request(upstreamUrl, request));

  if (!upstreamResponse.headers.get("content-type")?.includes("text/event-stream")) {
    // Inject CORS headers on every upstream response (including 4xx/5xx) so the
    // browser does not discard the body as a CORS / 404 Network error.
    const headers = withCorsHeaders(new Headers(upstreamResponse.headers));
    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers,
    });
  }

  const headers = new Headers(upstreamResponse.headers);
  headers.set("cache-control", "no-cache, no-transform");
  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: withCorsHeaders(headers),
  });
}

async function proxyEngineRequest(
  request: Request,
  engine: Env["ANIFY_ENGINE"],
): Promise<Response> {
  const upstreamResponse = await engine.fetch(request);

  if (!upstreamResponse.headers.get("content-type")?.includes("text/event-stream")) {
    return upstreamResponse;
  }

  const headers = new Headers(upstreamResponse.headers);
  headers.set("cache-control", "no-cache, no-transform");
  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers,
  });
}
