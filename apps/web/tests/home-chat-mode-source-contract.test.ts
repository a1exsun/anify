import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const homeRouteSource = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");

function readMatchedBlock(source: string, pattern: RegExp, description: string): string {
  const match = source.match(pattern);
  assert.ok(match, description);
  return match[1];
}

function readMenuArrayBlock(source: string, variableName: string): string {
  const startMarker = `const ${variableName}: Array<{ key: string; icon: typeof BookUser; label: string; action: () => void; id?: string }> = [`;
  const startIndex = source.indexOf(startMarker);

  assert.notEqual(startIndex, -1, `Expected ${variableName} to remain an explicit typed menu array in the home route`);

  const blockStart = startIndex + startMarker.length;
  const blockEnd = source.indexOf("\n  ];", blockStart);

  assert.notEqual(blockEnd, -1, `Expected ${variableName} to end with the shared array terminator`);

  return source.slice(blockStart, blockEnd);
}

function readMenuKeys(block: string): string[] {
  return [...block.matchAll(/key: "([^"]+)"/g)].map(([, key]) => key);
}

function assertExplicitMenuShape(block: string, expectedKeys: string[], description: string): void {
  assert.deepEqual(readMenuKeys(block), expectedKeys, `${description} should keep its current button order`);
  assert.equal((block.match(/icon:/g) ?? []).length, expectedKeys.length, `${description} should keep explicit icon bindings for each menu item`);
  assert.equal((block.match(/label:/g) ?? []).length, expectedKeys.length, `${description} should keep explicit label bindings for each menu item`);
  assert.equal((block.match(/action:/g) ?? []).length, expectedKeys.length, `${description} should keep explicit action bindings for each menu item`);
}

test("home route only normalizes chat and voice URL takeover modes", () => {

  assert.match(
    homeRouteSource,
    /type SearchParams = \{\s*mode\?: "voice" \| "chat";\s*\};/,
    "the home route should keep the search-param contract narrowed to chat and voice only",
  );
  assert.match(
    homeRouteSource,
    /validateSearch: \(search: Record<string, unknown>\): SearchParams => \(\{\s*mode: search\.mode === "voice" \? "voice" : search\.mode === "chat" \? "chat" : undefined,\s*\}\),/s,
    "validateSearch should continue accepting only ?mode=voice and ?mode=chat while normalizing every other value to undefined",
  );
});

test("home route URL takeover effect prevents replaying the same mode and keeps its dependency list narrow", () => {
  const effectBlock = readMatchedBlock(
    homeRouteSource,
    /useEffect\(\(\) => \{([\s\S]*?)\}, \[mode, chatMode, setChatMode\]\);/s,
    "Expected the home route to keep a dedicated URL-mode takeover effect",
  );

  assert.match(
    homeRouteSource,
    /const processedModeRef = useRef<string \| undefined>\(undefined\);/,
    "the home route should keep a processed-mode ref so URL takeover does not replay the same mode value",
  );
  assert.match(
    effectBlock,
    /if \(processedModeRef\.current === mode\) return;/,
    "the URL takeover effect should return early when the current URL mode has already been processed",
  );
  assert.equal(
    (homeRouteSource.match(/processedModeRef\.current = mode;/g) ?? []).length,
    3,
    "the processed-mode ref should only be written by the three URL takeover branches",
  );
});

test("home route keeps URL-mode auto takeover inside the effect while menu helpers remain direct actions", () => {
  const effectBlock = readMatchedBlock(
    homeRouteSource,
    /useEffect\(\(\) => \{([\s\S]*?)\}, \[mode, chatMode, setChatMode\]\);/s,
    "Expected the home route to keep a dedicated URL-mode takeover effect",
  );
  const enterTextModeBlock = readMatchedBlock(
    homeRouteSource,
    /const enterTextMode = \(\) => \{([\s\S]*?)\n  \};/s,
    "Expected the home route to keep a direct text-mode menu helper",
  );
  const enterVoiceModeBlock = readMatchedBlock(
    homeRouteSource,
    /const enterVoiceMode = async \(\) => \{([\s\S]*?)\n  \};/s,
    "Expected the home route to keep a direct voice-mode menu helper",
  );

  assert.match(
    effectBlock,
    /if \(mode === "voice" && chatMode !== "voice"\) \{\s*requestGyroPermission\(\)\.then\(\(\) => \{\s*setChatMode\("voice"\);\s*processedModeRef\.current = mode;\s*\}\);\s*\}/s,
    "voice URL takeover should keep requesting gyro permission before switching chat mode and marking the mode as processed",
  );
  assert.match(
    effectBlock,
    /else if \(mode === "chat" && chatMode !== "text"\) \{\s*setChatMode\("text"\);\s*processedModeRef\.current = mode;\s*\}/s,
    "chat URL takeover should keep switching directly to text mode and marking the mode as processed",
  );
  assert.match(
    effectBlock,
    /else if \(mode\) \{\s*\/\/ Mode matches current state, mark as processed\s*processedModeRef\.current = mode;\s*\}/s,
    "the URL takeover effect should keep marking matching modes as processed without forcing another mode transition",
  );
  assert.doesNotMatch(effectBlock, /DeviceOrientation|requestPermission|window\.dispatchEvent|console\.error/);
  assert.match(
    enterTextModeBlock,
    /setChatMode\("text"\);/,
    "the text-mode menu helper should remain a direct setChatMode helper",
  );
  assert.doesNotMatch(
    enterTextModeBlock,
    /processedModeRef|mode ===|requestGyroPermission/,
    "the text-mode menu helper should not own URL takeover or permission flow",
  );
  assert.match(
    enterVoiceModeBlock,
    /if \(!isChatMode\) \{\s*await requestGyroPermission\(\);\s*\}\s*setChatMode\("voice"\);/s,
    "the voice-mode menu helper should keep requesting gyro permission only when entering chat from the non-chat state",
  );
  assert.doesNotMatch(
    enterVoiceModeBlock,
    /processedModeRef|mode === "voice"|mode === "chat"|DeviceOrientation|requestPermission|window\.dispatchEvent|console\.error/,
    "the voice-mode menu helper should not own URL takeover bookkeeping",
  );
});

test("home route keeps gyro permission as a dedicated async helper gated by DeviceOrientationEvent availability", () => {
  const helperBlock = readMatchedBlock(
    homeRouteSource,
    /async function requestGyroPermission\(\) \{([\s\S]*?)\n\}\n\nfunction Dashboard/s,
    "Expected the home route to keep a dedicated requestGyroPermission helper above Dashboard",
  );

  assert.equal(
    (homeRouteSource.match(/async function requestGyroPermission\(\)/g) ?? []).length,
    1,
    "gyro permission should stay centralized in one dedicated async helper",
  );
  assert.match(
    helperBlock,
    /if \(typeof DeviceOrientationEvent !== "undefined"\) \{/,
    "the helper should keep gating the permission flow on DeviceOrientationEvent availability",
  );
  assert.match(
    helperBlock,
    /const DeviceOrientation = DeviceOrientationEvent as any;/,
    "the helper should keep aliasing DeviceOrientationEvent before probing requestPermission",
  );
  assert.match(
    helperBlock,
    /if \(typeof DeviceOrientation\.requestPermission === "function"\) \{/,
    "the helper should keep a dedicated iOS permission branch based on requestPermission",
  );
});

test("gyro permission helper keeps the granted-event dispatch, error logging, and non-iOS direct-pass branches", () => {
  const helperBlock = readMatchedBlock(
    homeRouteSource,
    /async function requestGyroPermission\(\) \{([\s\S]*?)\n\}\n\nfunction Dashboard/s,
    "Expected the home route to keep a dedicated requestGyroPermission helper above Dashboard",
  );

  assert.match(
    helperBlock,
    /try \{\s*const permission = await DeviceOrientation\.requestPermission\(\);/s,
    "the iOS permission branch should keep awaiting DeviceOrientation.requestPermission inside a try block",
  );
  assert.match(
    helperBlock,
    /if \(permission === "granted"\) \{\s*window\.dispatchEvent\(new CustomEvent\("gyro-permission-granted"\)\);\s*\}/s,
    "granted iOS permission should keep dispatching the shared gyro-permission-granted event",
  );
  assert.match(
    helperBlock,
    /catch \(error\) \{\s*console\.error\("Gyro permission error:", error\);\s*\}/s,
    "permission failures should keep surfacing through the dedicated Gyro permission error log",
  );
  assert.match(
    helperBlock,
    /else \{\s*\/\/ Non-iOS or older browsers don't need permission\s*window\.dispatchEvent\(new CustomEvent\("gyro-permission-granted"\)\);\s*\}/s,
    "the non-iOS branch should keep dispatching the same granted event directly when requestPermission is unavailable",
  );
  assert.equal(
    (helperBlock.match(/new CustomEvent\("gyro-permission-granted"\)/g) ?? []).length,
    2,
    "the helper should keep using one shared granted event in both the iOS-granted and non-iOS branches",
  );
});

test("home route keeps explicit normal, voice, and text menu arrays with the current chat-mode-specific ordering", () => {
  const normalModeMenuItemsBlock = readMenuArrayBlock(homeRouteSource, "normalModeMenuItems");
  const voiceModeMenuItemsBlock = readMenuArrayBlock(homeRouteSource, "voiceModeMenuItems");
  const textModeMenuItemsBlock = readMenuArrayBlock(homeRouteSource, "textModeMenuItems");

  assertExplicitMenuShape(
    normalModeMenuItemsBlock,
    ["contacts", "outfit", "dialogue", "voice"],
    "normalModeMenuItems",
  );
  assertExplicitMenuShape(
    voiceModeMenuItemsBlock,
    ["contacts", "outfit", "dialogue", "close"],
    "voiceModeMenuItems",
  );
  assertExplicitMenuShape(
    textModeMenuItemsBlock,
    ["contacts", "outfit", "voice", "close"],
    "textModeMenuItems",
  );
});

test("home route keeps the voice-call id scoped to the normal-mode voice entry and keeps close buttons bound to setChatMode off", () => {
  const normalModeMenuItemsBlock = readMenuArrayBlock(homeRouteSource, "normalModeMenuItems");
  const voiceModeMenuItemsBlock = readMenuArrayBlock(homeRouteSource, "voiceModeMenuItems");
  const textModeMenuItemsBlock = readMenuArrayBlock(homeRouteSource, "textModeMenuItems");

  assert.match(
    normalModeMenuItemsBlock,
    /\{ key: "voice", icon: Phone, label: t\("home\.menu\.voiceCall"\), action: enterVoiceMode, id: "voice-call-button" \}/,
    "normal mode should keep its last voice entry wired to enterVoiceMode and expose the voice-call-button id",
  );
  assert.match(
    voiceModeMenuItemsBlock,
    /\{ key: "close", icon: X, label: t\("home\.menu\.close"\), action: \(\) => setChatMode\("off"\) \}/,
    "voice mode should keep its last button wired to close chat mode via setChatMode(\"off\")",
  );
  assert.match(
    textModeMenuItemsBlock,
    /\{ key: "close", icon: X, label: t\("home\.menu\.close"\), action: \(\) => setChatMode\("off"\) \}/,
    "text mode should keep its last button wired to close chat mode via setChatMode(\"off\")",
  );
  assert.equal(
    (homeRouteSource.match(/id: "voice-call-button"/g) ?? []).length,
    1,
    "only the normal-mode voice entry should keep the voice-call-button id",
  );
});

test("home route selects and scopes one menu array before rendering the shared right-side button wiring", () => {
  const rightSideMenuBlock = readMatchedBlock(
    homeRouteSource,
    /\{\/\* Right side menu buttons \*\/\}\s*<div className="fixed right-4 top-4 z-50 flex flex-col gap-3">([\s\S]*?)\n      <\/div>\n\n      \{\/\* Character display \*\/\}/s,
    "Expected the home route to keep a dedicated right-side menu button container before the character stage",
  );

  assert.match(
    homeRouteSource,
    /const baseMenuItems = chatMode === "voice" \? voiceModeMenuItems : chatMode === "text" \? textModeMenuItems : normalModeMenuItems;/,
    "chat mode should select voice, text, or normal menu arrays once",
  );
  assert.match(
    rightSideMenuBlock,
    /\{scopedMenuItems\.map\(\(\{ key, icon: Icon, label, action, id \}\) => \(/,
    "the right-side menu should render the already-scoped menu array directly",
  );
  assert.match(
    rightSideMenuBlock,
    /<LiquidGlass\s+key=\{key\}\s+id=\{id\}\s+onClick=\{action\}\s*>/s,
    "menu buttons should keep passing key, optional id, and onClick action into LiquidGlass",
  );
  assert.match(
    rightSideMenuBlock,
    /<Icon size=\{24\} strokeWidth=\{2\} \/>/,
    "menu buttons should keep rendering the mapped icon component with the shared size and stroke width",
  );
  assert.match(
    rightSideMenuBlock,
    /<span className="sr-only">\{label\}<\/span>/,
    "menu buttons should keep exposing the mapped label through the sr-only span",
  );
});
