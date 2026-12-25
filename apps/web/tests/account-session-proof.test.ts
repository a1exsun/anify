import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testDir, "..");

function readProjectFile(relativePath: string): string {
  return readFileSync(path.join(projectRoot, relativePath), "utf8");
}

test("observeAccountSession only eagerly emits an already-restored authenticated session", () => {
  const source = readProjectFile("src/lib/account/session.ts");

  assert.match(source, /const initialSession = getCurrentAccountSession\(\);/);
  assert.match(source, /if \(initialSession\) \{\s*listener\(initialSession\);\s*\}/s);
  assert.doesNotMatch(source, /listener\(getCurrentAccountSession\(\)\);/);
});

test("current-user shares the canonical hosted Firebase Auth instance", () => {
  const source = readProjectFile("src/lib/auth/current-user.ts");
  const mainSource = readProjectFile("src/main.tsx");

  assert.match(source, /import \{ auth \} from ['"]@\/firebase['"];/);
  assert.doesNotMatch(source, /import\(['"]@\/firebase['"]\)/);
  assert.doesNotMatch(source, /cachedAuth|authLoadPromise|loadFirebaseAuth/);
  assert.doesNotMatch(mainSource, /import ['"]\.\/firebase['"];/);
});
