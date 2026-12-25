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

test("landing route resolves onboarding directly between language and character creation", () => {
  const source = readProjectFile("src/routes/landing.tsx");

  assert.doesNotMatch(source, /\bSHOW_MODE_SELECTION\b/, "landing should no longer keep a world-mode selection gate");
  assert.doesNotMatch(source, /\bModeSelection\b/, "landing should no longer import or render mode selection");
  assert.match(
    source,
    /const \[step, setStep\] = useState<LandingStep>\(\(\) => \(\s*isResetWorldOnboardingPending\(\) \? 'character' : 'language'\s*\)\);/s,
    "reset-world onboarding should jump directly to character creation",
  );
  assert.match(
    source,
    /const handleLanguageSelected = \(language: Language\) => \{\s*updateDisplay\(\{ language \}\);\s*setStep\('character'\);\s*\};/s,
    "normal onboarding should move directly from language selection to character creation",
  );
});

test("language selection previews immediately, transitions to confirm, supports back, and confirms the chosen language", () => {
  const source = readProjectFile("src/components/landing/LanguageSelection.tsx");

  assert.match(
    source,
    /const handleSelect = \(lang: Language\) => \{\s*setSelected\(lang\);\s*void setLanguage\(lang\);\s*window\.setTimeout\(\(\) => setPhase\("confirm"\), 400\);\s*\};/s,
    "choosing a language should preview it immediately and then transition into the confirm phase",
  );
  assert.match(
    source,
    /const handleBack = \(\) => \{\s*setPhase\("select"\);\s*setSelected\(null\);\s*\};/s,
    "the confirm phase should allow users to go back and re-open the language picker",
  );
  assert.match(
    source,
    /const handleConfirm = \(\) => \{\s*if \(selected\) \{\s*onComplete\(selected\);\s*\}\s*\};/s,
    "confirming language selection should delegate the chosen language through onComplete",
  );
});

test("character creation trims the submitted name, blocks empty submits, enforces max length, and delegates the trimmed value", () => {
  const source = readProjectFile("src/components/landing/CharacterCreation.tsx");

  assert.match(
    source,
    /if \(!name\.trim\(\) \|\| isSubmitting\) return;/,
    "character creation should refuse empty or duplicate submissions",
  );
  assert.match(
    source,
    /await onComplete\(name\.trim\(\)\);/,
    "character creation should pass the trimmed character name to onComplete",
  );
  assert.match(
    source,
    /maxLength=\{20\}/,
    "character creation should keep the 20-character cap on the name input",
  );
  // Keyboard and native submit-button behavior is exercised by continuous-flow.spec.ts.

});

test("landing completion initializes Engine Save, clears reset state, and navigates home", () => {
  const source = readProjectFile("src/routes/landing.tsx");
  const handleCharacterCreated = readMatchedBlock(
    source,
    /const handleCharacterCreated = async \(name: string\) => \{([\s\S]*?)\n  \};\n\n  return \(/s,
    "Expected landing.tsx to define handleCharacterCreated before rendering",
  );

  assert.doesNotMatch(
    source,
    /completeAccountOnboarding|completeLandingCharacterSetup|account\/profile/,
    "landing completion should not write Firebase account profile state",
  );
  assert.match(
    handleCharacterCreated,
    /const language = useSettingsStore\.getState\(\)\.display\.language;/,
    "save initialization should use the persisted display language",
  );
  assert.doesNotMatch(handleCharacterCreated, /getResetWorldOnboardingLanguage|updateDisplay/u);
  assert.doesNotMatch(handleCharacterCreated, /localStorage\.(?:getItem|setItem)/u);
  assert.match(
    handleCharacterCreated,
    /const envelope = parseRemoteSaveEnvelope\(await api\.request\('\/v1\/player\/save',[\s\S]*method: 'POST',[\s\S]*JSON\.stringify\(\{ name, worldId: 'anthromyth', language \}\)[\s\S]*setRemoteSaveRecord\(envelope\.record, envelope\);\s*await mutateSave\(envelope\.record\?\.game \?\? null, false\);/s,
    "landing completion should initialize the canonical Engine save and publish its returned record and game cache",
  );
  assert.doesNotMatch(handleCharacterCreated, /status\?: number|!== 409/u);
  assert.match(
    handleCharacterCreated,
    /clearResetWorldOnboarding\(\);\s*navigate\(\{ to: '\/' \}\);/s,
    "landing completion should clear reset-world onboarding state before navigating home",
  );
});
