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

test("shared auth entry derives its mode exclusively from the canonical login and register routes", () => {
  const loginSource = readProjectFile("src/routes/_auth/login.tsx");
  const registerSource = readProjectFile("src/routes/_auth/register.tsx");

  assert.match(
    loginSource,
    /interface AuthEntryPageProps \{\s*mode\?: AuthMode;\s*loginSearch\?: LoginRouteSearch;\s*\}[\s\S]*export function AuthEntryPage\(\{ mode = "login", loginSearch \}: AuthEntryPageProps\)/,
    "the shared auth entry component should accept one route-owned mode and default to login",
  );
  assert.match(
    loginSource,
    /<Link className="auth-page__inline-link auth-page__footer-link" to="\/register">/,
    "login mode should navigate to the canonical register route",
  );
  assert.match(
    loginSource,
    /<Link className="auth-page__inline-link auth-page__footer-link" search=\{\{\}\} to="\/login">/,
    "register mode should navigate back to the canonical login route",
  );
  assert.doesNotMatch(
    loginSource,
    /useState<AuthMode>|handleModeLinkClick|setMode\(/,
    "auth routing should not keep a second local mode state or prevent canonical navigation",
  );
  assert.match(
    registerSource,
    /import \{ AuthEntryPage \} from "\.\/login";[\s\S]*return <AuthEntryPage mode="register" \/>;/,
    "/register should stay a dedicated route that opens the shared auth page in register mode",
  );
});

test("password login blocks missing credentials and maps the stable login error contracts", () => {
  const source = readProjectFile("src/routes/_auth/login.tsx");

  assert.match(
    source,
    /if \(!email \|\| !password\) \{\s*setLoginError\(t\("auth\.login\.errors\.missingEmailOrPassword"\)\);\s*return;\s*\}/s,
    "login submit should reject missing credentials before calling the password login helper",
  );
  assert.match(
    source,
    /if \(code === "email-unverified"\) \{\s*message = t\("auth\.login\.errors\.verifyEmailFirst"\);\s*\} else if \(code === "user-not-found"\) \{\s*message = t\("auth\.login\.errors\.noAccountFound"\);\s*\} else if \(code === "invalid-credentials"\) \{\s*message = t\("auth\.login\.errors\.wrongPassword"\);\s*\} else if \(code === "rate-limited"\) \{\s*message = t\("auth\.login\.errors\.tooManyRequests"\);\s*\}/s,
    "login UI should keep the unverified, missing-account, wrong-password, and rate-limit mappings distinct",
  );
});

test("email-unverified login attempts are terminated in the session helper before the UI maps the error", () => {
  const loginSource = readProjectFile("src/routes/_auth/login.tsx");
  const sessionSource = readProjectFile("src/lib/account/session.ts");

  assert.match(
    sessionSource,
    /const credential = await signInWithEmailAndPassword\(auth,\s*email\.trim\(\),\s*password\.trim\(\)\);/,
    "the password login helper should trim credentials before signing in",
  );
  assert.match(
    sessionSource,
    /if \(!credential\.user\.emailVerified\) \{\s*await signOut\(auth\)\.catch\(\(\) => undefined\);\s*throw new AccountError\('email-unverified', 'Email verification is required before login\.'\);\s*\}/s,
    "unverified accounts should be signed out immediately and rethrown as the email-unverified contract",
  );
  assert.match(
    loginSource,
    /if \(code === "email-unverified"\) \{\s*message = t\("auth\.login\.errors\.verifyEmailFirst"\);\s*\}/,
    "the login screen should translate the email-unverified contract into the verify-email-first feedback",
  );
});

test("social login buttons wire Google and Apple entrypoints and preserve popup-cancel feedback", () => {
  const source = readProjectFile("src/routes/_auth/login.tsx");

  assert.match(
    source,
    /onClick=\{\(\) => handleProviderSignIn\("google", loginWithGoogle, t\("auth\.login\.errors\.googleFailed"\)\)\}/,
    "the Google button should call the shared provider helper with loginWithGoogle",
  );
  assert.match(
    source,
    /onClick=\{\(\) => handleProviderSignIn\("apple", loginWithApple, t\("auth\.login\.errors\.appleFailed"\)\)\}/,
    "the Apple button should call the shared provider helper with loginWithApple",
  );
  assert.match(
    source,
    /const message = code === "auth\/popup-closed-by-user" \|\| code === "auth\/cancelled-popup-request"\s*\?\s*t\("auth\.login\.canceled"\)\s*:\s*fallbackMessage;/s,
    "popup cancellation should keep its dedicated canceled feedback instead of falling through to provider failure",
  );
});

test("the forgot-password entrypoint on /login only opens embedded recover mode", () => {
  const source = readProjectFile("src/routes/_auth/login.tsx");

  assert.match(
    source,
    /<Link className="auth-page__inline-link auth-page__inline-link--muted" search=\{\{ recover: "true" \}\} to="\/login">/,
    "forgot-password should remain an in-page /login recover transition rather than a separate route",
  );
});
