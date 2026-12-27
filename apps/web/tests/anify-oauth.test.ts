import assert from "node:assert/strict";
import test from "node:test";

import type { AuthRequest, CompleteAuthorizationOptions } from "@cloudflare/workers-oauth-provider";

import {
  MCP_ACCESS_TOKEN_TTL_SECONDS,
  MCP_REFRESH_TOKEN_TTL_SECONDS,
  MCP_SCOPE,
  FirebaseRefreshError,
  buildOAuthReturnPath,
  completeAnifyAuthorization,
  isAllowedOAuthRedirectUri,
  isSafeOAuthReturnPath,
  parseAnifyOAuthProps,
  proxyMcp,
  refreshFirebaseSession,
  unauthenticatedMcpResponse,
} from "../server/anify-oauth.ts";

const firebaseLookupResponse = {
  users: [
    {
      localId: "user-1",
      email: "alex@example.com",
      emailVerified: true,
      displayName: "Alex",
    },
  ],
};

test("anify oauth exchanges a verified Firebase session for a provider authorization code", async () => {
  let completion: CompleteAuthorizationOptions | undefined;
  const oauth = {
    async parseAuthRequest(request: Request): Promise<AuthRequest> {
      const url = new URL(request.url);
      return {
        responseType: url.searchParams.get("response_type") ?? "",
        clientId: url.searchParams.get("client_id") ?? "",
        redirectUri: url.searchParams.get("redirect_uri") ?? "",
        scope: (url.searchParams.get("scope") ?? "").split(" ").filter(Boolean),
        state: url.searchParams.get("state") ?? "",
        codeChallenge: url.searchParams.get("code_challenge") ?? undefined,
        codeChallengeMethod: url.searchParams.get("code_challenge_method") ?? undefined,
        resource: url.searchParams.get("resource") ?? undefined,
      };
    },
    async completeAuthorization(options: CompleteAuthorizationOptions): Promise<{ redirectTo: string }> {
      completion = options;
      return { redirectTo: "http://127.0.0.1:19433/callback?code=provider-code&state=state-1" };
    },
  };
  const request = new Request(
    "https://anify.ai/oauth/authorize/complete?response_type=code&client_id=client-1&redirect_uri=http%3A%2F%2F127.0.0.1%3A19433%2Fcallback&scope=anify%3Aadventure&state=state-1&code_challenge=challenge&code_challenge_method=S256&resource=https%3A%2F%2Fanify.ai%2Fmcp",
    {
      method: "POST",
      headers: {
        authorization: "Bearer initial-firebase-id-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({ refreshToken: "initial-firebase-refresh-token" }),
    },
  );

  const response = await completeAnifyAuthorization(request, oauth, "test-key", fakeFirebaseFetch);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    redirectTo: "http://127.0.0.1:19433/callback?code=provider-code&state=state-1",
  });
  assert.equal(completion?.userId, "user-1");
  assert.deepEqual(completion?.scope, [MCP_SCOPE]);
  assert.deepEqual(completion?.metadata, { label: "alex@example.com" });
  assert.deepEqual(completion?.props, {
    type: "firebase",
    uid: "user-1",
    email: "alex@example.com",
    displayName: "Alex",
    firebaseIdToken: "refreshed-firebase-id-token",
    firebaseRefreshToken: "rotated-firebase-refresh-token",
  });
});

test("anify oauth refreshes and rotates the upstream Firebase session", async () => {
  const session = await refreshFirebaseSession("firebase-refresh-token", "test-key", fakeFirebaseFetch);

  assert.deepEqual(session, {
    idToken: "refreshed-firebase-id-token",
    refreshToken: "rotated-firebase-refresh-token",
    expiresIn: 3600,
  });
  assert.equal(MCP_ACCESS_TOKEN_TTL_SECONDS, 3300);
  assert.equal(MCP_REFRESH_TOKEN_TTL_SECONDS, 2592000);
});

test("anify oauth distinguishes terminal and transient Firebase refresh failures", async () => {
  await assert.rejects(
    refreshFirebaseSession("invalid", "test-key", async () => new Response(null, { status: 400 })),
    (error: unknown) => error instanceof FirebaseRefreshError && error.code === "invalid_grant",
  );
  await assert.rejects(
    refreshFirebaseSession("rate-limited", "test-key", async () => new Response(null, {
      status: 429,
      headers: { "retry-after": "15" },
    })),
    (error: unknown) => (
      error instanceof FirebaseRefreshError
      && error.code === "temporarily_unavailable"
      && error.retryAfter === "15"
    ),
  );
});

test("anify mcp replaces the Codex token with the current Firebase token before calling Engine", async () => {
  const engineRequests: Array<{
    authorization: string | null;
    body: unknown;
    cookie: string | null;
    operationId: string | null;
  }> = [];
  const response = await proxyMcp(
    new Request("https://anify.ai/mcp", {
      method: "POST",
      headers: {
        authorization: "Bearer codex-oauth-access-token",
        "content-type": "application/json",
        cookie: "private-browser-cookie=value",
        "x-anify-operation-id": "operation-1",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }),
    {
      async fetch(request: Request): Promise<Response> {
        engineRequests.push({
          authorization: request.headers.get("authorization"),
          body: await request.json(),
          cookie: request.headers.get("cookie"),
          operationId: request.headers.get("x-anify-operation-id"),
        });
        return Response.json({ jsonrpc: "2.0", id: 1, result: { tools: [] } });
      },
    },
    "current-firebase-id-token",
  );

  assert.equal(response.status, 200);
  assert.deepEqual(engineRequests, [
    {
      authorization: "Bearer current-firebase-id-token",
      body: { jsonrpc: "2.0", id: 1, method: "tools/list" },
      cookie: null,
      operationId: "operation-1",
    },
  ]);
});

test("anify mcp challenges unauthenticated clients with protected resource metadata", async () => {
  const response = unauthenticatedMcpResponse(new Request("https://anify.ai/mcp"));

  assert.equal(response.status, 401);
  assert.match(
    response.headers.get("www-authenticate") ?? "",
    /resource_metadata="https:\/\/anify\.ai\/\.well-known\/oauth-protected-resource\/mcp"/,
  );
});

test("anify oauth props reject malformed grants", () => {
  assert.equal(parseAnifyOAuthProps(null), null);
  assert.equal(parseAnifyOAuthProps({ type: "firebase", uid: "user-1" }), null);
});

test("anify oauth sends the answer to this computer or to a listed AI, and the login returns to /authorize", () => {
  assert.equal(isAllowedOAuthRedirectUri("http://127.0.0.1:19433/callback"), true);
  assert.equal(isAllowedOAuthRedirectUri("https://localhost:5173/callback"), true);
  const claude = "https://claude.ai/api/mcp/auth_callback";
  const chatgpt = "https://chatgpt.com/connector/oauth/aB3_x-9";
  for (const listed of [claude, "https://claude.com/api/mcp/auth_callback", "https://chatgpt.com/connector_platform_oauth_redirect", chatgpt]) {
    assert.equal(isAllowedOAuthRedirectUri(listed), true, listed);
    for (const lookalike of [
      listed.replace("https://", "https://www."), listed.replace("https:", "http:"), listed.replace("https://", "https://user@"),
      listed.replace(".com/", ".com.evil.example/").replace(".ai/", ".ai.evil.example/"), listed.replace(/(\.com|\.ai)\//, "$1:8443/"),
      listed.replace("https://", "https://evil.example/"), listed.replace("https:", "HTTPS:"),
      `${listed}/more`, `${listed}/`, `${listed}/../x`, `${listed}#x`, `${listed}?x=1`, `${listed}%2Fmore`, `${listed}\n`, ` ${listed}`,
    ]) assert.equal(isAllowedOAuthRedirectUri(lookalike), false, JSON.stringify(lookalike));
  }
  for (const other of ["https://evil.example/callback", "https://chatgpt.com/connector/oauth/", "https://chatgpt.com/connector/oauth", "https://claude.ai/", "https://claude.ai/api/mcp/auth_callback2"]) {
    assert.equal(isAllowedOAuthRedirectUri(other), false, other);
  }

  const returnPath = buildOAuthReturnPath({
    client_id: "client-1",
    redirect_uri: "http://127.0.0.1:19433/callback",
    response_type: "code",
    state: "state-1",
  });
  assert.equal(returnPath.startsWith("/authorize?"), true);
  assert.equal(isSafeOAuthReturnPath(returnPath), true);
  for (const unsafe of ["/login", "https://evil.example/authorize", "//evil.example/authorize", "/\\evil.example/authorize"]) {
    assert.equal(isSafeOAuthReturnPath(unsafe), false, unsafe);
  }
});

async function fakeFirebaseFetch(input: string | URL | Request): Promise<Response> {
  const url = String(input);
  if (url.includes("securetoken.googleapis.com")) {
    return Response.json({
      id_token: "refreshed-firebase-id-token",
      refresh_token: "rotated-firebase-refresh-token",
      expires_in: "3600",
    });
  }
  if (url.includes("identitytoolkit.googleapis.com")) {
    return Response.json(firebaseLookupResponse);
  }
  throw new Error(`Unexpected Firebase URL: ${url}`);
}
