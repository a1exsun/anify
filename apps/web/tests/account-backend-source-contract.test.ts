import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testDir, "..");

function readProjectFile(relativePath: string): string {
  const absolutePath = path.join(projectRoot, relativePath);
  assert.equal(existsSync(absolutePath), true, `Expected ${relativePath} to exist`);
  return readFileSync(absolutePath, "utf8");
}

test("account profile uses hosted Firebase Auth while player state comes from Engine Save", () => {
  const accountProfileSource = readProjectFile("src/lib/account/profile.ts");
  const playerStateSource = readProjectFile("src/lib/player-state.ts");

  assert.match(
    accountProfileSource,
    /await updateProfile\(user, \{ displayName, photoURL \}\);/,
    "account display name and avatar should update the hosted Firebase Auth user directly",
  );
  assert.match(
    playerStateSource,
    /await api\.request\('\/v1\/player\/save', \{ method: 'GET', suppressGlobalError: true \}\)/,
    "player onboarding state should load from the canonical Engine save",
  );
  assert.match(
    playerStateSource,
    /characterName: envelope\.record\.profile\.name,\s*isInitialized: envelope\.record\.profile\.isInitialized,/s,
    "player state should be projected from the Engine-owned profile",
  );
  assert.doesNotMatch(
    `${accountProfileSource}\n${playerStateSource}`,
    /account\/profile|dataConnect|requestAccountApi|clearPlayerProfile|loadAccountProfile/,
    "profile helpers should not retain backend profile, Data Connect, profile-clear, or fake async load paths",
  );
});

test("account usage helpers stay on the account usage facade without token fallback routes", () => {
  const source = readProjectFile("src/lib/account/usage.ts");
  const mapperSource = readProjectFile("src/lib/account/usage-mapper.ts");

  assert.match(
    source,
    /path: '\/account\/usage\/summary'/,
    "usage summary should read from the account usage facade",
  );
  assert.match(
    source,
    /path: `\/account\/usage\/events\?limit=\$\{limit\}&offset=\$\{offset\}`/,
    "usage events should read from the account usage facade",
  );
  assert.doesNotMatch(
    source,
    /\/tokens\/summary|\/tokens\/events|shouldFallbackToLegacy/,
    "usage helpers should not keep token-route fallbacks or fallback branching",
  );
  assert.doesNotMatch(
    mapperSource,
    /balanceTokens|billingPeriodEnd|billingPeriodStart|entitlementSource|gameUid|hardLimitTokens|softLimitTokens|topupBalanceTokens/,
    "usage mapping should only accept the canonical entitlement and top-up response schema",
  );
});

test("password reset helpers use hosted Firebase Auth for request, verification, and confirmation", () => {
  const source = readProjectFile("src/lib/account/auth.ts");

  assert.match(
    source,
    /await sendPasswordResetEmail\(auth, email\.trim\(\), \{\s*url: continueUrl,\s*\}\);/s,
    "forgot-password requests should use the configured Firebase Auth instance",
  );
  assert.match(
    source,
    /await confirmPasswordReset\(auth, oobCode, newPassword\);/,
    "password reset confirmation should use the configured Firebase Auth instance",
  );
  assert.match(
    source,
    /return await verifyPasswordResetCode\(auth, oobCode\);/,
    "reset-link verification should remain the explicit local Firebase verification step",
  );
  assert.doesNotMatch(
    source,
    /account\/auth\/password-reset|requestAccountApi|shouldFallbackToLegacy/,
    "password reset should not retain the Firebase Functions facade or fallback branching",
  );
});

test("shared API transports use bearer authorization without legacy x-user-id headers", () => {
  const sharedApiSource = readProjectFile("src/lib/api.ts");
  const accountTransportSource = readProjectFile("src/lib/account/transport.ts");

  assert.match(
    sharedApiSource,
    /headers\[['"]Authorization['"]\]\s*=\s*`Bearer \$\{token\}`;/,
    "shared api requests should attach Firebase bearer tokens when available",
  );
  assert.match(
    accountTransportSource,
    /headers\.Authorization\s*=\s*`Bearer \$\{token\}`;/,
    "account transport requests should attach Firebase bearer tokens when required",
  );
  assert.doesNotMatch(
    sharedApiSource,
    /x-user-id/,
    "shared api requests should not attach legacy x-user-id headers",
  );
  assert.doesNotMatch(
    accountTransportSource,
    /x-user-id/,
    "account transport requests should not attach legacy x-user-id headers",
  );
});

test("local Web development routes every API request through Engine", () => {
  const viteSource = readProjectFile("vite.config.ts");
  const serverUrlSource = readProjectFile("src/lib/server-url.ts");

  assert.match(
    viteSource,
    /"\/api": \{\s*target: engineProxyTarget,/s,
    "the canonical API proxy should target Engine",
  );
  assert.doesNotMatch(
    viteSource,
    /VITE_DEV_FIREBASE_API_PROXY_TARGET|firebaseApiProxyTarget|127\.0\.0\.1:5001|Functions emulator|Firestore emulator/,
    "local Web development should not retain a direct Firebase emulator route",
  );
  assert.doesNotMatch(
    viteSource,
    /"\/api\/account": \{/,
    "account should share the canonical Engine API proxy",
  );
  assert.match(serverUrlSource, /return '\/api';/);
  assert.doesNotMatch(
    serverUrlSource,
    /VITE_GAME_SERVER_URL|VITE_API_URL|LOCAL_DEV_GAME_SERVER_URL/,
    "browser API traffic should have one same-origin gateway without direct Engine URL fallbacks",
  );
});

test("local Web development shares the preview Worker OAuth state without a local emulator", () => {
  const viteSource = readProjectFile("vite.config.ts");

  for (const path of [
    "/.well-known/oauth-authorization-server",
    "/.well-known/oauth-protected-resource/mcp",
    "/mcp",
    "/oauth/authorize/complete",
    "/oauth/register",
    "/token",
  ]) {
    assert.match(viteSource, new RegExp(`"${path.replaceAll("/", "\\/")}"`));
  }
  assert.match(viteSource, /workerDevProxyPlugin\(webWorkerProxyTarget\)/);
  assert.match(viteSource, /remapWorkerResource\(upstreamUrl\.searchParams, localOrigin, upstreamResource\)/);
  assert.match(viteSource, /remapWorkerTokenBody\(/);
  assert.match(
    viteSource,
    /VITE_WEB_WORKER_PROXY_TARGET.*anify-web-preview\.xsun\.workers\.dev/s,
  );
  assert.doesNotMatch(
    viteSource,
    /OAUTH.*(?:emulator|127\.0\.0\.1:\d{4})/iu,
  );
});

test("account infrastructure has no legacy transport or usage aliases", () => {
  const transportSource = readProjectFile("src/lib/account/transport.ts");
  const accountIndexSource = readProjectFile("src/lib/account/index.ts");

  assert.equal(existsSync(path.join(projectRoot, "src/lib/token-usage.ts")), false);
  assert.match(transportSource, /case 'code-invalid':/);
  assert.match(transportSource, /case 'code-missing':/);
  assert.match(transportSource, /case 'code-used':/);
  assert.doesNotMatch(
    `${transportSource}\n${accountIndexSource}`,
    /authMode|E_AUTH_|E_REDEMPTION_|E_CODE_|getCurrentAccountUser|observeAccountUser/,
    "the canonical account path should not retain Functions-auth mappings or compatibility aliases",
  );
});
