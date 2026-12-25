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

function readMatchedBlock(source: string, pattern: RegExp, description: string): string {
  const match = source.match(pattern);
  assert.ok(match, description);
  return match[1];
}

function readRootOnboardingGuardEffect(): string {
  const source = readProjectFile("src/routes/__root.tsx");
  return readMatchedBlock(
    source,
    /React\.useEffect\(\(\) => \{\s*\/\/ If auth status is still loading, do nothing yet([\s\S]*?)\n  \}, \[bootstrapProfileInitialized, bootstrapStatus, isAuthenticated, isPublic, location\.pathname, navigate\]\);/s,
    "Expected __root.tsx to keep a dedicated onboarding guard effect gated by auth/bootstrap state",
  );
}

test("root onboarding continuity keeps the unauthenticated /login redirect outside the ready-only guard block", () => {
  const guardEffect = readRootOnboardingGuardEffect();

  assert.match(
    guardEffect,
    /if \(isAuthenticated === null\) \{\s*return;\s*\}/s,
    "the guard should no-op while auth state is still unresolved",
  );
  assert.match(
    guardEffect,
    /if \(!isAuthenticated && !isPublic\) \{\s*navigate\(\{ to: "\/login" \}\);\s*return;\s*\}/s,
    "unauthenticated access to non-public routes should always redirect to /login and exit early",
  );
  assert.match(
    guardEffect,
    /if \(isAuthenticated && bootstrapStatus === "ready"\) \{/,
    "landing/intro continuity redirects should stay gated behind authenticated ready bootstrap state",
  );
});

test("reset-world onboarding pending wins first, forces /landing, and returns before later branches run", () => {
  const guardEffect = readRootOnboardingGuardEffect();

  assert.match(
    guardEffect,
    /const forceResetOnboarding = isResetWorldOnboardingPending\(\);/,
    "the root guard should read the reset-world onboarding pending flag",
  );
  assert.match(
    guardEffect,
    /if \(forceResetOnboarding\) \{\s*if \(!isOnLanding && !isPublic\) \{\s*navigate\(\{ to: "\/landing" \}\);\s*\}\s*return;\s*\}/s,
    "pending reset-world onboarding should force authenticated non-public traffic onto /landing and stop there",
  );
});

test("not-yet-initialized accounts are forced through landing and cannot manually enter /intro", () => {
  const guardEffect = readRootOnboardingGuardEffect();
  const publicPaths = readMatchedBlock(
    readProjectFile("src/routes/__root.tsx"),
    /const PUBLIC_PATHS = \[([^\]]*)\] as const;/,
    "Expected __root.tsx to declare PUBLIC_PATHS",
  );

  assert.match(
    guardEffect,
    /if \(bootstrapProfileInitialized === false && !isOnLanding && !isPublic\) \{\s*\/\/ Not initialized → force onboarding\s*navigate\(\{ to: "\/landing" \}\);\s*\}/s,
    "non-public traffic, including /intro, should be pushed to /landing until bootstrapProfileInitialized becomes true",
  );
  assert.doesNotMatch(publicPaths, /"\/intro"/, "/intro must stay non-public so the landing redirect covers it");
});

test("initialized accounts reach home without any local intro flag", () => {
  const guard = readRootOnboardingGuardEffect();
  assert.match(guard, /bootstrapProfileInitialized === true && isOnLanding/);
  assert.doesNotMatch(guard, /isIntroCompleted|\/intro|\/adventure/);
});
