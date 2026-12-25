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

test("login route search validation keeps embedded recover and reset state on /login", () => {
  const source = readProjectFile("src/routes/_auth/login.tsx");

  assert.match(
    source,
    /type LoginRouteSearch = \{\s*oauthCallback\?: string;\s*oobCode\?: string;\s*recover\?: "true";\s*\};/s,
    "login route search should model OAuth callback, password reset, and recover state on the shared /login route",
  );
  assert.match(
    source,
    /oauthCallback:\s*typeof search\.oauthCallback === "string" && isSafeOAuthReturnPath\(search\.oauthCallback\)\s*\? search\.oauthCallback\s*: undefined,\s*oobCode: typeof search\.oobCode === "string" \? search\.oobCode : undefined,\s*recover: search\.recover === "true" \|\| search\.recover === "1" \? "true" : undefined,/s,
    "search validation should preserve safe OAuth callbacks, oobCode, and recover=true/1 on the login route",
  );
  assert.match(
    source,
    /const oobCode = loginSearch\?\.oobCode\?\.trim\(\) \?\? "";\s*const isPasswordResetView = oobCode\.length > 0;\s*const isLoginMode = mode === "login";\s*const showForgotPasswordPanel = isLoginMode && !isPasswordResetView && loginSearch\?\.recover === "true";/s,
    "embedded recover mode should only render from /login search state outside of reset mode",
  );
});

test("embedded forgot-password flow in login.tsx keeps users on /login and maps auth feedback", () => {
  const source = readProjectFile("src/routes/_auth/login.tsx");

  assert.match(
    source,
    /<Link className="auth-page__inline-link auth-page__inline-link--muted" search=\{\{ recover: "true" \}\} to="\/login">/,
    "the forgot-password CTA should open recover mode through /login search state",
  );
  assert.match(
    source,
    /if \(!email\) \{\s*setForgotPasswordError\(t\("auth\.forgotPassword\.errors\.missingEmail"\)\);\s*return;\s*\}/s,
    "forgot-password submit should block empty emails before requesting a reset",
  );
  assert.match(
    source,
    /await requestPasswordReset\(email,\s*`\$\{window\.location\.origin\}\/login`\);/,
    "forgot-password requests should continue back through the shared /login route",
  );
  assert.match(
    source,
    /if \(code === "user-not-found"\) \{\s*message = t\("auth\.forgotPassword\.errors\.noAccountFound"\);\s*\} else if \(code === "invalid-email"\) \{\s*message = t\("auth\.forgotPassword\.errors\.invalidEmail"\);\s*\}/s,
    "forgot-password should keep distinct no-account and invalid-email mappings",
  );
  assert.match(
    source,
    /setForgotPasswordSuccess\(t\("auth\.forgotPassword\.success", \{ email \}\)\);/,
    "forgot-password success should echo the submitted email",
  );
  assert.match(
    source,
    /<Link className="auth-page__inline-link" search=\{\{\}\} to="\/login">/,
    "recover mode should offer a plain /login exit without a dedicated forgot-password route",
  );
});

test("removed forgot-password routes are absent from runtime path registries", () => {
  const rootSource = readProjectFile("src/routes/__root.tsx");

  assert.match(rootSource, /const PUBLIC_PATHS = \["\/authorize", "\/login", "\/register"\] as const;/u);
  assert.doesNotMatch(rootSource, /\/forgot-password/u);
});

test("embedded reset mode in login.tsx verifies oobCode and falls back to recover mode when invalid", () => {
  const source = readProjectFile("src/routes/_auth/login.tsx");

  assert.match(
    source,
    /React\.useEffect\(\(\) => \{\s*if \(!isPasswordResetView\) \{/s,
    "reset behavior should be driven by the /login reset search state",
  );
  assert.match(
    source,
    /setIsResetVerifying\(true\);[\s\S]*void verifyPasswordResetToken\(oobCode\)/,
    "the canonical login route should enter reset verification directly without a second auth-mode state",
  );
  assert.match(
    source,
    /\.catch\(\(error\) => \{\s*if \(cancelled\) \{\s*return;\s*\}\s*console\.error\("Verify reset code error:", error\);\s*setResetError\(t\("auth\.forgotPasswordReset\.errors\.invalidOrExpiredLink"\)\);/s,
    "invalid or expired reset codes should map to the shared reset-link error state",
  );
  assert.match(
    source,
    /<Link className="auth-page__inline-link" search=\{\{ recover: "true" \}\} to="\/login">/,
    "invalid reset state should route users back into recover mode on /login",
  );
});

test("embedded reset submit validates passwords, applies the code, and returns to plain /login", () => {
  const source = readProjectFile("src/routes/_auth/login.tsx");

  assert.match(
    source,
    /if \(resetForm\.newPassword\.length < 6\) \{\s*setResetError\(t\("auth\.forgotPasswordReset\.errors\.passwordTooShort"\)\);\s*return;\s*\}/s,
    "reset submit should enforce the minimum password length before applying the reset code",
  );
  assert.match(
    source,
    /if \(resetForm\.newPassword !== resetForm\.confirmPassword\) \{\s*setResetError\(t\("auth\.forgotPasswordReset\.errors\.passwordsDoNotMatch"\)\);\s*return;\s*\}/s,
    "reset submit should reject mismatched confirmation passwords",
  );
  assert.match(
    source,
    /if \(!oobCode\) \{\s*setResetError\(t\("auth\.forgotPasswordReset\.errors\.missingCode"\)\);\s*return;\s*\}/s,
    "reset submit should refuse to continue without the login route oobCode",
  );
  assert.match(
    source,
    /await applyPasswordResetCode\(oobCode,\s*resetForm\.newPassword\);/,
    "reset submit should apply the code from /login search state",
  );
  assert.match(
    source,
    /setResetSuccess\(t\("auth\.forgotPasswordReset\.resetSuccess"\)\);\s*setCountdown\(3\);/s,
    "successful reset should begin the login return countdown",
  );
  assert.match(
    source,
    /if \(countdown <= 0\) \{\s*void navigate\(\{ search: \{\}, to: "\/login" \}\);\s*return;\s*\}/s,
    "countdown completion should clear search state and land on plain /login",
  );
});
