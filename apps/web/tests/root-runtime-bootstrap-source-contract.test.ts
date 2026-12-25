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

function readRootSource(): string {
  return readProjectFile("src/routes/__root.tsx");
}

test("root runtime bootstrapping auto-loads the anthromyth default world only for authenticated non-public world-data routes", () => {
  const source = readRootSource();
  const defaultWorldEffect = readMatchedBlock(
    source,
    /React\.useEffect\(\(\) => \{([\s\S]*?)\n  \}, \[currentWorld, isAuthenticated, isPublic, loadWorld, needsWorldData\]\);/s,
    "Expected __root.tsx to keep a dedicated default-world bootstrap effect",
  );

  assert.match(
    source,
    /const WORLD_DATA_PATHS = \["\/", "\/intro", "\/me", "\/memories", "\/cg", "\/battle", "\/adventure"\] as const;/,
    "world-data bootstrap should stay scoped to the documented world-data route set",
  );
  assert.match(
    source,
    /const DEFAULT_MAIN_WORLD = "anthromyth";/,
    "the root layout should continue to pin the default world to anthromyth",
  );
  assert.match(
    source,
    /const defaultWorldLoadAttemptedRef = React\.useRef\(false\);/,
    "the root layout should keep a one-shot ref that prevents duplicate default-world load attempts",
  );
  assert.match(
    defaultWorldEffect,
    /if \(isAuthenticated !== true \|\| isPublic \|\| !needsWorldData\) \{\s*defaultWorldLoadAttemptedRef\.current = false;\s*return;\s*\}/s,
    "default-world loading should reset its one-shot flag whenever auth, route visibility, or world-data need no longer applies",
  );
  assert.match(
    defaultWorldEffect,
    /if \(currentWorld \|\| defaultWorldLoadAttemptedRef\.current\) \{\s*return;\s*\}/s,
    "default-world loading should bail once a world exists or a load attempt already ran",
  );
  assert.match(
    defaultWorldEffect,
    /defaultWorldLoadAttemptedRef\.current = true;\s*void loadWorld\(DEFAULT_MAIN_WORLD\)\.catch\(\(error\) => \{\s*console\.error\("\[RootLayout\] Failed to load default world:", error\);\s*\}\);/s,
    "authenticated world-data routes without a current world should trigger a single anthromyth load and log failures",
  );
});

test("root loading overlay only blocks non-public auth resolution", () => {
  const source = readRootSource();
  const appReadyBlock = readMatchedBlock(
    source,
    /const authKnown = isAuthenticated !== null;\n([\s\S]*?)\n\n  return \(/s,
    "Expected __root.tsx to keep the consolidated app readiness block ahead of the root return",
  );

  assert.match(
    appReadyBlock,
    /const authReady = isPublic \|\| authKnown;/,
    "public routes should bypass waiting for auth resolution",
  );
  assert.match(
    appReadyBlock,
    /const isExploreLike = location\.pathname === "\/explore" \|\| location\.pathname === "\/explore-test" \|\| location\.pathname === "\/battle";/,
    "the loading contract should continue to treat /explore, /explore-test, and /battle as special explore-like routes",
  );
  assert.match(appReadyBlock, /const appReady = authReady;/);
  assert.doesNotMatch(
    appReadyBlock,
    /currentWorld|needsWorldData|loadWorld|exploreLoadPhase/,
    "the overlay should not claim to wait for world bootstrap or explore-scene readiness that __root.tsx does not actually gate on",
  );
  assert.match(
    source,
    /\{!appReady && \(\s*<div className="pointer-events-none fixed inset-0 z-\[9999\] flex items-center justify-center bg-black">/s,
    "the full-screen loading overlay should remain wired directly to the consolidated appReady flag",
  );
});

test('root never redirects an existing save away from the apartment', () => {
  assert.doesNotMatch(readRootSource(), /canonicalAdventureLocation|navigate\(\{ to: "\/(intro|battle|adventure)"/);
  assert.doesNotMatch(readFileSync('src/adventure-entry/useAdventureRouting.ts', 'utf8'), /navigate|\/explore/);
});

test("account bootstrap notice stays scoped to app-content pages and only appears for degraded/error bootstrap states with categorized retry messaging", () => {
  const rootSource = readRootSource();
  const appContentBranch = readMatchedBlock(
    rootSource,
    /: \(\s*<div className="app-content">([\s\S]*?)<\/div>\s*\)\s*\}/s,
    "Expected __root.tsx to keep a dedicated app-content branch in the root renderer",
  );
  const accountBootstrapNoticeSource = readProjectFile("src/components/AccountBootstrapNotice.tsx");

  assert.match(
    appContentBranch,
    /\{!isPublic && !isAdminRoute && <AccountBootstrapNotice \/>\}/,
    "the bootstrap notice should stay mounted at the top of setup-dependent app-content pages",
  );
  assert.match(
    accountBootstrapNoticeSource,
    /if \(status !== "degraded" && status !== "error"\) \{\s*return null;\s*\}/s,
    "the notice should stay hidden until bootstrap status degrades or errors",
  );
  assert.match(
    accountBootstrapNoticeSource,
    /case "offline":[\s\S]*?case "service-unavailable":[\s\S]*?case "timeout":[\s\S]*?case "unauthorized":[\s\S]*?default:[\s\S]*?unknown/s,
    "the notice should continue to map offline, service-unavailable, timeout, unauthorized, and unknown bootstrap categories",
  );
  assert.match(
    accountBootstrapNoticeSource,
    /onClick=\{requestRetry\}/,
    "the notice should keep exposing the bootstrap retry action",
  );
  assert.match(
    accountBootstrapNoticeSource,
    /t\("common\.accountBootstrap\.retry"\)/,
    "the notice should keep its dedicated retry label",
  );
});
