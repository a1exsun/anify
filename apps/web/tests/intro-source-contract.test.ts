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

function readQuotedEntries(block: string): string[] {
  return Array.from(block.matchAll(/"([^"]+)"/g), (match) => match[1]);
}

test("intro route keeps exactly nine ordered filenames and derives same-origin URLs from them", () => {
  const source = readProjectFile("src/routes/intro.tsx");
  const filenamesBlock = readMatchedBlock(
    source,
    /const INTRO_IMAGE_FILENAMES = \[([\s\S]*?)\] as const;/s,
    "Expected intro.tsx to define the ordered intro image filename list",
  );

  assert.deepEqual(
    readQuotedEntries(filenamesBlock),
    ["1.webp", "2.webp", "3.webp", "4.webp", "5.webp", "6.webp", "7.webp", "8.webp", "9.webp"],
    "intro should keep the stable nine-image filename sequence",
  );
  assert.match(source, /`\/r2\/web\/v1\/prologue\/\$\{filename\}`/);
});

test("intro route switches between the english and chinese copy arrays based on display language", () => {
  const source = readProjectFile("src/routes/intro.tsx");
  const englishCopyBlock = readMatchedBlock(
    source,
    /const INTRO_IMAGE_COPY_EN = \[([\s\S]*?)\] as const;/s,
    "Expected intro.tsx to define english intro copy",
  );
  const chineseCopyBlock = readMatchedBlock(
    source,
    /const INTRO_IMAGE_COPY_ZH = \[([\s\S]*?)\] as const;/s,
    "Expected intro.tsx to define chinese intro copy",
  );

  assert.equal(
    readQuotedEntries(englishCopyBlock).length,
    9,
    "english intro copy should stay aligned with the nine intro images",
  );
  assert.equal(
    readQuotedEntries(chineseCopyBlock).length,
    9,
    "chinese intro copy should stay aligned with the nine intro images",
  );
  assert.match(
    source,
    /const displayLanguage = useSettingsStore\(\(state\) => state\.display\.language\);/,
    "intro should read the display language from the settings store",
  );
  assert.match(
    source,
    /const introImageCopy = displayLanguage === "zh" \? INTRO_IMAGE_COPY_ZH : INTRO_IMAGE_COPY_EN;/,
    "intro copy should switch directly between the zh and en arrays",
  );
  assert.match(
    source,
    /const activeImageCopy = introImageCopy\[activeIndex\] \?\? introImageCopy\[0\];[\s\S]*\{activeImageCopy\}/s,
    "the active intro copy should come from the selected language array and render on screen",
  );
});

test("intro advance enters the Engine-started adventure or the canonical starting town without a hardcoded adventure", () => {
  const introSource = readProjectFile("src/routes/intro.tsx");
  const resetFlowSource = readProjectFile("src/lib/resetWorldFlow.ts");
  const handleAdvance = readMatchedBlock(
    introSource,
    /const handleAdvance = \(\) => \{([\s\S]*?)\n  \};\n\n  const handleImageLoad/s,
    "Expected intro.tsx to define handleAdvance before handleImageLoad",
  );

  assert.match(
    handleAdvance,
    /markIntroCompleted\(accountUid\);\s*navigate\(save\?\.adventure\s*\? \{ to: "\/adventure", search: \{ area: save\.adventure\.areaId, world: save\.worldId \} \}\s*: \{ to: "\/explore" \}\);/,
  );
  assert.doesNotMatch(handleAdvance, /explore\.enter|aurora-crystal-cavern/);
  assert.match(
    handleAdvance,
    /setActiveIndex\(\(current\) => current \+ 1\);/,
    "non-final intro clicks should advance exactly one page forward",
  );
  assert.match(
    resetFlowSource,
    /const INTRO_COMPLETED_STORAGE_KEY_PREFIX = "anify\.intro-completed";/,
    "intro completion should use the stable localStorage key prefix",
  );
  assert.match(
    resetFlowSource,
    /export function markIntroCompleted\(uid: string\): void \{\s*const storage = getLocalStorage\(\);\s*storage\?\.setItem\(getIntroCompletedStorageKey\(uid\), "1"\);\s*\}/s,
    "markIntroCompleted should persist completion for the authenticated uid",
  );
});

test("intro progress percent drives the top motion bar width, image alt text, and the final-page hint", () => {
  const source = readProjectFile("src/routes/intro.tsx");
  const altMatches = Array.from(
    source.matchAll(/alt=\{t\("intro\.imageAlt", \{ index: activeIndex \+ 1 \}\)\}/g),
  );

  assert.match(
    source,
    /const progressPercent = \(\(activeIndex \+ 1\) \/ INTRO_IMAGE_URLS\.length\) \* 100;/,
    "progressPercent should stay derived from the active intro index over the total image count",
  );
  assert.match(
    source,
    /animate=\{\{ width: `\$\{progressPercent\}%` \}\}/,
    "the top motion progress bar should animate its width from progressPercent",
  );
  assert.equal(
    altMatches.length,
    2,
    "both intro image rendering branches should use the translated image-alt contract",
  );
  assert.match(
    source,
    /<span>\{activeIndex >= INTRO_IMAGE_URLS\.length - 1 \? t\("intro\.tapToEnter"\) : t\("intro\.tapToContinue"\)\}<\/span>/,
    "the completion hint should switch from tap-to-continue to tap-to-enter on the last page",
  );
});

test("intro preloads the next image and caches its natural dimensions into imageSizes", () => {
  const source = readProjectFile("src/routes/intro.tsx");
  const preloadEffect = readMatchedBlock(
    source,
    /useEffect\(\(\) => \{\s*const nextImageUrl = INTRO_IMAGE_URLS\[activeIndex \+ 1\];([\s\S]*?)\n  \}, \[activeIndex\]\);/s,
    "Expected intro.tsx to preload the next image from an activeIndex effect",
  );

  assert.match(
    preloadEffect,
    /if \(!nextImageUrl\) \{\s*return;\s*\}/s,
    "preloading should no-op when there is no next intro image",
  );
  assert.match(
    preloadEffect,
    /const image = new Image\(\);/,
    "preloading should instantiate a fresh Image object for the next intro frame",
  );
  assert.match(
    preloadEffect,
    /image\.onload = \(\) => \{\s*if \(!image\.naturalWidth \|\| !image\.naturalHeight\) \{\s*return;\s*\}[\s\S]*setImageSizes\(\(current\) => \{[\s\S]*const existingSize = current\[nextImageUrl\];[\s\S]*if \(existingSize\?\.width === image\.naturalWidth && existingSize\.height === image\.naturalHeight\) \{\s*return current;\s*\}[\s\S]*\[nextImageUrl\]: \{\s*width: image\.naturalWidth,\s*height: image\.naturalHeight,\s*\},[\s\S]*\}\);\s*\};/s,
    "preload onload should cache the next image naturalWidth/naturalHeight into imageSizes",
  );
  assert.match(
    preloadEffect,
    /image\.src = nextImageUrl;/,
    "preloading should assign the next intro url onto image.src",
  );
});

test("getIntroImageSize uses contain scaling plus minimum viewport coverage before returning scaled dimensions", () => {
  const source = readProjectFile("src/routes/intro.tsx");
  const getIntroImageSize = readMatchedBlock(
    source,
    /function getIntroImageSize\(viewportSize: Size, imageSize\?: Size\): Size \| undefined \{([\s\S]*?)\n\}/s,
    "Expected intro.tsx to define getIntroImageSize",
  );

  assert.match(
    source,
    /const MIN_VIEWPORT_COVERAGE_RATIO = 0\.75;/,
    "intro image sizing should keep the minimum viewport coverage ratio constant",
  );
  assert.match(
    getIntroImageSize,
    /if \(!imageSize \|\| imageSize\.width <= 0 \|\| imageSize\.height <= 0\) \{\s*return undefined;\s*\}/s,
    "image sizing should bail out on missing or non-positive natural image dimensions",
  );
  assert.match(
    getIntroImageSize,
    /const containScale = Math\.min\(\s*viewportSize\.width \/ imageSize\.width,\s*viewportSize\.height \/ imageSize\.height,\s*\);/s,
    "image sizing should start from the contain scale",
  );
  assert.match(
    getIntroImageSize,
    /const minWidthScale = \(viewportSize\.width \* MIN_VIEWPORT_COVERAGE_RATIO\) \/ imageSize\.width;/,
    "image sizing should derive the minimum width coverage scale",
  );
  assert.match(
    getIntroImageSize,
    /const minHeightScale = \(viewportSize\.height \* MIN_VIEWPORT_COVERAGE_RATIO\) \/ imageSize\.height;/,
    "image sizing should derive the minimum height coverage scale",
  );
  assert.match(
    getIntroImageSize,
    /const scale = Math\.max\(containScale, minWidthScale, minHeightScale\);/,
    "image sizing should choose the largest of contain, min-width, and min-height scales",
  );
  assert.match(
    getIntroImageSize,
    /return \{\s*width: imageSize\.width \* scale,\s*height: imageSize\.height \* scale,\s*\};/s,
    "image sizing should return scaled width and height from the chosen scale",
  );
});

test('the intro needs an explicit painting grant and cannot start a GM run on its own', () => {
  const source = readProjectFile('src/routes/intro.tsx');
  assert.match(source, /canShowOpening\(record\?\.uid, save\)/);
  assert.match(source, /onLeave: clearOpening/);
  assert.doesNotMatch(source, /sendMessage|ANIFY_GM_INVOCATION/);
});
