import type { AuthRequest, OAuthHelpers } from "@cloudflare/workers-oauth-provider";

const FIREBASE_LOOKUP_URL = "https://identitytoolkit.googleapis.com/v1/accounts:lookup";
const FIREBASE_REFRESH_URL = "https://securetoken.googleapis.com/v1/token";
const MCP_METADATA_PATH = "/.well-known/oauth-protected-resource/mcp";

/** Where AIs on the web take the answer to an authorization. To let another one in, add its whole address here. */
const CLOUD_CALLBACKS: readonly (string | RegExp)[] = [
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
  "https://chatgpt.com/connector_platform_oauth_redirect",
  // ChatGPT gives every connector an address of its own.
  /^https:\/\/chatgpt\.com\/connector\/oauth\/[A-Za-z0-9_-]+$/,
];

export const MCP_SCOPE = "anify:adventure";
export const MCP_ACCESS_TOKEN_TTL_SECONDS = 3300;
export const MCP_REFRESH_TOKEN_TTL_SECONDS = 2592000;

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type AnifyOAuthProps = {
  type: "firebase";
  uid: string;
  email: string | null;
  displayName: string | null;
  firebaseIdToken: string;
  firebaseRefreshToken: string;
};

export type FirebaseSession = {
  idToken: string;
  refreshToken: string;
  expiresIn: number;
};

export type McpBinding = {
  fetch(request: Request): Promise<Response>;
};

type OAuthCompletion = Pick<OAuthHelpers, "parseAuthRequest" | "completeAuthorization">;

type FirebaseLookupUser = {
  displayName?: string;
  email?: string;
  emailVerified?: boolean;
  localId?: string;
};

type AuthenticatedUser = {
  displayName: string | null;
  email: string | null;
  emailVerified: boolean;
  uid: string;
};

export class FirebaseRefreshError extends Error {
  readonly code: "invalid_grant" | "temporarily_unavailable";
  readonly statusCode: number;
  readonly retryAfter: string | null;

  constructor(
    code: "invalid_grant" | "temporarily_unavailable",
    message: string,
    statusCode: number,
    retryAfter: string | null = null,
  ) {
    super(message);
    this.name = "FirebaseRefreshError";
    this.code = code;
    this.statusCode = statusCode;
    this.retryAfter = retryAfter;
  }
}

/** Whom the player is asked about. The name is what the program wrote about itself, and only a request that can be allowed gets one. */
export async function describeAnifyClient(
  request: Request,
  oauth: Pick<OAuthHelpers, "parseAuthRequest" | "lookupClient">,
): Promise<Response> {
  try {
    const oauthRequest = await oauth.parseAuthRequest(request);
    const refusal = refusalOf(oauthRequest, request);
    if (refusal) return refusal;
    const { clientId } = oauthRequest;
    const client = await oauth.lookupClient(clientId);
    if (!client) throw new Error("Unknown client.");
    return json({ name: plainName(client.clientName) || clientId }, 200, noStoreHeaders());
  } catch (error) {
    return oauthError("invalid_request", error instanceof Error ? error.message : "Invalid authorization request.", 400);
  }
}

/** Why nobody can allow this request, whatever the player says. */
function refusalOf({ redirectUri, codeChallenge, resource = [] }: AuthRequest, { url }: Request): Response | null {
  if (!isAllowedOAuthRedirectUri(redirectUri)) {
    return oauthError("invalid_request", "The OAuth redirect URI is not allowed.", 400);
  }
  // The library takes a request that names S256 but brings no challenge as one without PKCE.
  if (!codeChallenge) {
    return oauthError("invalid_request", "PKCE with S256 is required.", 400);
  }
  if ([resource].flat().some((address) => new URL(address).origin !== new URL(url).origin)) {
    return oauthError("invalid_request", "The resource belongs to another site.", 400);
  }
  return null;
}

/** The name without what could end its quotation marks, turn the text around it or hide in it. */
function plainName(name = ""): string {
  return [...name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}"“”„‟«»「」『』＂]/gu, "").trim()].slice(0, 40).join("");
}

export async function completeAnifyAuthorization(
  request: Request,
  oauth: OAuthCompletion,
  firebaseApiKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<Response> {
  if (request.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405, noStoreHeaders());
  }

  const idToken = bearerToken(request.headers.get("authorization"));
  if (!idToken) {
    return oauthError("invalid_request", "Missing Firebase ID token.", 401);
  }

  const payload = await readJsonObject(request);
  const suppliedRefreshToken = stringField(payload, "refreshToken");
  if (!suppliedRefreshToken) {
    return oauthError("invalid_request", "Missing Firebase refresh token.", 400);
  }

  try {
    const authorizedUser = await verifyFirebaseIdToken(idToken, firebaseApiKey, fetchImpl);
    if (!authorizedUser.emailVerified) {
      return oauthError("access_denied", "Email verification is required.", 403);
    }

    const firebaseSession = await refreshFirebaseSession(suppliedRefreshToken, firebaseApiKey, fetchImpl);
    const refreshedUser = await verifyFirebaseIdToken(firebaseSession.idToken, firebaseApiKey, fetchImpl);
    if (!refreshedUser.emailVerified || refreshedUser.uid !== authorizedUser.uid) {
      return oauthError("invalid_grant", "Firebase session does not match the signed-in user.", 400);
    }

    const oauthRequest = await oauth.parseAuthRequest(request);
    const refusal = refusalOf(oauthRequest, request);
    if (refusal) return refusal;
    const scope = grantedScope(oauthRequest);
    if (!scope) {
      return oauthError("invalid_scope", "Only anify:adventure is supported.", 400);
    }

    const props: AnifyOAuthProps = {
      type: "firebase",
      uid: refreshedUser.uid,
      email: refreshedUser.email,
      displayName: refreshedUser.displayName,
      firebaseIdToken: firebaseSession.idToken,
      firebaseRefreshToken: firebaseSession.refreshToken,
    };
    const { redirectTo } = await oauth.completeAuthorization({
      request: oauthRequest,
      userId: refreshedUser.uid,
      metadata: { label: refreshedUser.email ?? refreshedUser.uid },
      scope,
      props,
    });

    return json({ redirectTo }, 200, noStoreHeaders());
  } catch (error) {
    if (error instanceof FirebaseRefreshError) {
      const headers: Record<string, string> = {};
      if (error.retryAfter) {
        headers["retry-after"] = error.retryAfter;
      }
      return oauthError(error.code, error.message, error.statusCode, headers);
    }
    const description = error instanceof Error ? error.message : "Authorization failed.";
    return oauthError("invalid_grant", description, 400);
  }
}

export async function refreshFirebaseSession(
  refreshToken: string,
  firebaseApiKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FirebaseSession> {
  const response = await fetchImpl(`${FIREBASE_REFRESH_URL}?key=${firebaseApiKey}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });

  if (!response.ok) {
    if (response.status === 429) {
      throw new FirebaseRefreshError(
        "temporarily_unavailable",
        "Firebase token refresh was rate limited.",
        429,
        response.headers.get("retry-after"),
      );
    }
    if (response.status >= 500) {
      throw new FirebaseRefreshError(
        "temporarily_unavailable",
        "Firebase token refresh is temporarily unavailable.",
        503,
      );
    }
    throw new FirebaseRefreshError("invalid_grant", "Firebase refresh token is invalid.", 400);
  }

  const payload = await response.json() as unknown;
  if (!isObject(payload)) {
    throw new FirebaseRefreshError(
      "temporarily_unavailable",
      "Firebase token refresh returned an invalid response.",
      503,
    );
  }

  const idToken = stringField(payload, "id_token");
  const rotatedRefreshToken = stringField(payload, "refresh_token");
  const expiresIn = positiveNumberField(payload, "expires_in");
  if (!idToken || !rotatedRefreshToken || !expiresIn) {
    throw new FirebaseRefreshError(
      "temporarily_unavailable",
      "Firebase token refresh returned incomplete credentials.",
      503,
    );
  }

  return {
    idToken,
    refreshToken: rotatedRefreshToken,
    expiresIn,
  };
}

export function parseAnifyOAuthProps(value: unknown): AnifyOAuthProps | null {
  if (!isObject(value) || value.type !== "firebase") {
    return null;
  }
  const uid = stringField(value, "uid");
  const firebaseIdToken = stringField(value, "firebaseIdToken");
  const firebaseRefreshToken = stringField(value, "firebaseRefreshToken");
  if (!uid || !firebaseIdToken || !firebaseRefreshToken) {
    return null;
  }
  return {
    type: "firebase",
    uid,
    email: nullableStringField(value, "email"),
    displayName: nullableStringField(value, "displayName"),
    firebaseIdToken,
    firebaseRefreshToken,
  };
}

export async function proxyMcp(
  request: Request,
  service: McpBinding,
  firebaseIdToken: string,
): Promise<Response> {
  const upstreamRequest = new Request(request);
  const forwardedHeaders = new Set([
    "accept",
    "content-type",
    "mcp-protocol-version",
    "x-anify-operation-id",
  ]);
  for (const name of Array.from(upstreamRequest.headers.keys())) {
    if (!forwardedHeaders.has(name.toLowerCase())) {
      upstreamRequest.headers.delete(name);
    }
  }
  upstreamRequest.headers.set("authorization", `Bearer ${firebaseIdToken}`);

  const upstream = await service.fetch(upstreamRequest);
  const headers = {
    ...corsHeaders(),
    "content-type": upstream.headers.get("content-type") ?? "application/json; charset=utf-8",
  };
  return new Response(upstream.body, {
    status: upstream.status,
    headers,
  });
}

export function unauthenticatedMcpResponse(request: Request): Response {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  const origin = new URL(request.url).origin;
  return json(
    {
      error: "invalid_token",
      error_description: "Missing or invalid access token",
    },
    401,
    {
      ...noStoreHeaders(),
      ...corsHeaders(),
      "www-authenticate": `Bearer realm="OAuth", resource_metadata="${origin}${MCP_METADATA_PATH}", error="invalid_token", error_description="Missing or invalid access token"`,
    },
  );
}

export function isSafeOAuthReturnPath(value: string): boolean {
  try {
    const url = new URL(value, "https://web.invalid");
    return url.origin === "https://web.invalid" && url.pathname === "/authorize";
  } catch {
    return false;
  }
}

export function isCloudCallback(value: string): boolean {
  return CLOUD_CALLBACKS.some((allowed) => typeof allowed === "string" ? allowed === value : allowed.test(value));
}

/** Programs on the player's own computer, and the AIs of the list. */
export function isAllowedOAuthRedirectUri(value: string): boolean {
  if (isCloudCallback(value)) return true;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return false;
    }
    return ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}

async function verifyFirebaseIdToken(idToken: string, firebaseApiKey: string, fetchImpl: FetchLike): Promise<AuthenticatedUser> {
  const response = await fetchImpl(`${FIREBASE_LOOKUP_URL}?key=${firebaseApiKey}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  if (!response.ok) {
    throw new Error("Firebase ID token could not be verified.");
  }

  const payload = await response.json() as { users?: FirebaseLookupUser[] };
  const user = payload.users?.[0];
  if (!user?.localId) {
    throw new Error("Firebase token lookup returned no user.");
  }

  return {
    uid: user.localId,
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    emailVerified: user.emailVerified === true,
  };
}

function grantedScope(request: AuthRequest): string[] | null {
  const requested = request.scope.length > 0 ? request.scope : [MCP_SCOPE];
  return requested.every((scope) => scope === MCP_SCOPE) ? requested : null;
}

async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  try {
    const value = await request.json() as unknown;
    return isObject(value) ? value : {};
  } catch {
    return {};
  }
}

function bearerToken(value: string | null): string | null {
  const match = value?.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(value: Record<string, unknown>, key: string): string | null {
  const field = value[key];
  return typeof field === "string" && field.trim() ? field.trim() : null;
}

function nullableStringField(value: Record<string, unknown>, key: string): string | null {
  const field = value[key];
  return typeof field === "string" ? field : null;
}

function positiveNumberField(value: Record<string, unknown>, key: string): number | null {
  const field = value[key];
  const parsed = typeof field === "number" ? field : typeof field === "string" ? Number(field) : Number.NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function oauthError(
  error: string,
  description: string,
  status: number,
  headers: Record<string, string> = {},
): Response {
  return json({ error, error_description: description }, status, {
    ...noStoreHeaders(),
    ...headers,
  });
}

function json(payload: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...headers,
    },
  });
}

function noStoreHeaders(): Record<string, string> {
  return {
    "cache-control": "no-store",
    pragma: "no-cache",
  };
}

function corsHeaders(): Record<string, string> {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "authorization, content-type, idempotency-key, mcp-protocol-version, x-anify-operation-id",
    "access-control-max-age": "600",
  };
}
