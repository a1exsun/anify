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

function readRegisterSubmitBlock(): string {
  const source = readProjectFile("src/routes/_auth/login.tsx");
  const match = source.match(
    /const handleRegisterSubmit = async \(event: FormEvent\) => \{([\s\S]*?)\n  \};\n\n  const handleForgotPasswordSubmit/s,
  );

  assert.ok(match, "Expected login.tsx to define handleRegisterSubmit before handleForgotPasswordSubmit");
  return match[1];
}

test("register submit trims credentials, blocks invalid input, maps stable errors, and opens the install guide", () => {
  const registerSubmit = readRegisterSubmitBlock();

  assert.match(
    registerSubmit,
    /const email = registerForm\.email\.trim\(\);\s*const password = registerForm\.password\.trim\(\);/s,
    "register submit should trim the email and password before validation",
  );
  assert.match(
    registerSubmit,
    /if \(!email \|\| !password\) \{\s*setRegisterError\(t\("auth\.register\.errors\.missingEmailOrPassword"\)\);\s*return;\s*\}/s,
    "register submit should block missing credentials before calling the account helper",
  );
  assert.match(
    registerSubmit,
    /await registerWithPassword\(email,\s*password\);/,
    "register submit should delegate account creation to registerWithPassword",
  );
  assert.match(
    registerSubmit,
    /if \(code === "email-in-use"\) \{\s*message = t\("auth\.register\.errors\.emailInUse"\);\s*\} else if \(code === "invalid-email"\) \{\s*message = t\("auth\.register\.errors\.invalidEmail"\);\s*\} else if \(code === "weak-password"\) \{\s*message = t\("auth\.register\.errors\.weakPassword"\);\s*\}/s,
    "register submit should keep email-in-use, invalid-email, and weak-password mappings distinct",
  );
  assert.match(
    registerSubmit,
    /await registerWithPassword\(email,\s*password\);\s*await navigate\(\{ to: "\/register", search: \{ guide: "verify" \}, state: \{ registeredEmail: email \} \}\);/,
    "register success should open the guide with the submitted trimmed email kept out of the URL",
  );
  assert.doesNotMatch(
    registerSubmit,
    /navigate\(\{ to: "\/" \}\)/,
    "register success should not auto-login or navigate to the home route",
  );
});

test("registerWithPassword creates the account and sends verification through hosted Firebase Auth", () => {
  const source = readProjectFile("src/lib/account/auth.ts");

  assert.match(
    source,
    /await createUserWithEmailAndPassword\(auth, email\.trim\(\), password\.trim\(\)\);/,
    "registerWithPassword should create the account through the configured Firebase Auth instance",
  );
  assert.match(
    source,
    /await sendEmailVerification\(credential\.user\);[\s\S]*finally \{\s*await signOut\(auth\);\s*\}/s,
    "registration should send verification and leave no implicit signed-in session",
  );
  assert.doesNotMatch(
    source,
    /account\/auth\/register|requestAccountApi|shouldFallbackToLegacy/,
    "registration should not retain the Firebase Functions facade or fallback branching",
  );
});
