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

test("root app-shell visibility derives AppDock and ChatInput from scene-background routing plus home-page chat mode", () => {
  const rootSource = readRootSource();
  const chatModeSource = readProjectFile("src/contexts/ChatModeContext.tsx");

  assert.match(
    rootSource,
    /const showAppDock = isSceneBackgroundRoute;/,
    "AppDock visibility should remain derived directly from scene-background routes",
  );
  assert.match(
    rootSource,
    /const isHomePage = location\.pathname === "\/";/,
    "the root layout should keep a dedicated home-route gate for shared chat input",
  );
  assert.match(
    rootSource,
    /const showChatInput = isHomePage && isChatMode;/,
    "ChatInput should only become eligible on the home route while chat mode is active",
  );
  assert.match(
    rootSource,
    /const shouldShowAppDock = showAppDock && !showChatInput;/,
    "home-page chat mode should continue suppressing AppDock so the bottom area belongs to ChatInput",
  );
  assert.match(
    rootSource,
    /const chatInputMode = chatMode === "off" \? "text" : chatMode;/,
    "ChatInput should keep coercing the off state to text when it is mounted",
  );
  assert.match(
    chatModeSource,
    /const isChatMode = chatMode !== "off";/,
    "shared chat-mode eligibility should continue to treat both text and voice as active chat modes",
  );
});

test("AppDock and ChatInput mount only in app-content and delegate sends to game data", () => {
  const rootSource = readRootSource();
  const appContentBranch = readMatchedBlock(
    rootSource,
    /: \(\s*<div className="app-content">([\s\S]*?)<\/div>\s*\)\s*\}/s,
    "Expected __root.tsx to keep a dedicated app-content branch for non-explore routes",
  );
  const exploreContentBranch = readMatchedBlock(
    rootSource,
    /\{isExploreLike \? \(\s*(<div\s+className="explore-content"[\s\S]*?<\/div>)\s*\) : \(/s,
    "Expected __root.tsx to keep a dedicated explore-content branch",
  );

  assert.match(
    appContentBranch,
    /<AnimatePresence>\s*\{shouldShowAppDock && <AppDock key="app-dock" \/>\}\s*<\/AnimatePresence>/s,
    "AppDock should stay inside its own AnimatePresence within the non-explore app-content branch",
  );
  assert.doesNotMatch(
    exploreContentBranch,
    /AppDock|ChatInput/,
    "AppDock and ChatInput should not leak into the explore-content branch",
  );
  assert.match(
    appContentBranch,
    /<AnimatePresence>\s*\{showChatInput && \(\s*<ChatInput\s+key="chat-input"\s+mode=\{chatInputMode\}\s+disabled=\{chatStreaming \|\| !chatReady\}\s+onSendMessage=\{handleSendMessage\}\s*\/>\s*\)\}\s*<\/AnimatePresence>/s,
    "ChatInput should stay inside its own AnimatePresence within the app-content branch",
  );
  assert.match(
    rootSource,
    /const \{ chatStreaming, chatReady, sendMessage \} = useGameData\(\);/,
    "the root layout should keep reading sendMessage and active-run state from useGameData for homepage text sending",
  );
  assert.match(
    rootSource,
    /const handleSendMessage = React\.useCallback\(\s*async \(message: string\) => \{\s*await sendMessage\(message\);\s*\},\s*\[sendMessage\]\s*\);/s,
    "the root layout should keep delegating homepage text sends directly through sendMessage(message)",
  );
});
