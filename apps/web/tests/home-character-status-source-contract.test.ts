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

function readHomeRouteSource(): string {
  return readProjectFile("src/routes/index.tsx");
}

test("home status renders Engine projections without local numeric rules", () => {
  const source = readHomeRouteSource();
  assert.match(source, /const displayedCharacter = activeCharacter \?\? defaultCharacter;/);
  assert.match(source, /currentWorld\?\.characterAffection\[displayedCharacter\.id\]/);
  assert.match(source, /const affectionLevel = affection\?\.level \?\? '—';/);
  assert.match(source, /const affectionProgress = affection\?\.progress \?\? 0;/);
  assert.match(source, /const characterLevel = save\?\.player.level \?\? '—';/);
  assert.match(source, /const characterProgress = save\?\.characterStats.levelProgress \?\? 0;/);
  assert.doesNotMatch(source, /Math\.(floor|min|max)|favorability|DEFAULT_PLAYER|savePlayer/);
});

test("home route keeps the left-side status indicator wiring for character name, level, and affection rows", () => {
  const homeRouteSource = readHomeRouteSource();
  const statusBlock = readMatchedBlock(
    homeRouteSource,
    /\{\/\* Left side status indicators \*\/\}\s*<div className="fixed left-4 top-4 z-50 flex flex-col gap-4 items-start">([\s\S]*?)\n      <\/div>\n\n      \{\/\* Right side menu buttons \*\/\}/s,
    "Expected the home route to keep a dedicated left-side status indicator container before the right-side menu buttons",
  );

  assert.match(
    homeRouteSource,
    /\{\/\* Left side status indicators \*\/\}/,
    "the left-side status indicator intent comment should remain in place",
  );
  assert.match(
    statusBlock,
    /\{\/\* Character Name \*\/\}[\s\S]*?<Sparkles[\s\S]*?\{characterName\}/s,
    "the name row should keep using Sparkles and rendering the derived characterName",
  );
  assert.match(
    statusBlock,
    /\{\/\* Character Level \*\/\}[\s\S]*?<Star[\s\S]*?\{characterLevel\}/s,
    "the level row should keep using Star and rendering the derived characterLevel",
  );
  assert.equal(
    statusBlock.includes("style={{ width: `${characterProgress}%`,"),
    true,
    "the level row progress bar should keep binding its width to the derived characterProgress percentage",
  );
  assert.match(
    statusBlock,
    /\{\/\* Affection Level \*\/\}[\s\S]*?<Heart[\s\S]*?\{affectionLevel\}/s,
    "the affection row should keep using Heart and rendering the derived affectionLevel",
  );
  assert.equal(
    statusBlock.includes("style={{ width: `${affectionProgress}%`,"),
    true,
    "the affection row progress bar should keep binding its width to the derived affectionProgress percentage",
  );
});
