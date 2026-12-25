import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../src/components/BackgroundMusicPlayer.tsx", import.meta.url), "utf8");

test("browser autoplay blocking is handled as expected UI state instead of a runtime warning", () => {
  assert.match(
    source,
    /catch \(error\) \{\s*if \(isAutoplayBlockedError\(error\)\) \{[\s\S]*?return false;\s*\}\s*console\.warn/,
  );
});

test("playback interruption during route cleanup is not reported as a runtime warning", () => {
  assert.match(
    source,
    /if \(isPlaybackInterruptedError\(error\)\) \{\s*return false;\s*\}\s*console\.warn/,
  );
});
