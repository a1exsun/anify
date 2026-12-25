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

test("home route consumes the hook-owned atomic history recovery state", () => {
  const homeRouteSource = readHomeRouteSource();
  const gameDataSource = readProjectFile("src/contexts/GameDataContext.tsx");

  assert.match(
    homeRouteSource,
    /const \{ messages, chatHistoryLoading: isHistoryLoading \} = useGameData\(\);/,
    "the home route should consume the loading state from the conversation hook",
  );
  assert.match(
    gameDataSource,
    /loadHistory: true/u,
    "the home conversation hook should own initial history loading and active-run recovery",
  );
  assert.doesNotMatch(
    homeRouteSource,
    /refreshHistory\(/u,
    "the home route must not race the hook's atomic history-and-active-run recovery",
  );
});

test("home chat loading is projected without an external history refresh effect", () => {
  const homeRouteSource = readHomeRouteSource();
  assert.doesNotMatch(
    homeRouteSource,
    /setIsHistoryLoading/u,
    "the home route must not maintain a second loading lifecycle outside the conversation hook",
  );
});

test("text-mode transcript wiring keeps threading messages and empty-history loading notice through the chat panel", () => {
  const textModePanelBlock = readMatchedBlock(
    readHomeRouteSource(),
    /\{chatMode === "text" && \(([\s\S]*?)\n      \)\}/s,
    "Expected the home route to keep a dedicated text-mode transcript panel",
  );

  assert.match(
    textModePanelBlock,
    /<ChatPanelLayout>\s*<CharacterChatTranscript/s,
    "text mode should keep rendering CharacterChatTranscript inside ChatPanelLayout",
  );
  assert.match(
    textModePanelBlock,
    /messages=\{messages\}/,
    "the text transcript should keep receiving the current messages from useGameData",
  );
  assert.match(
    textModePanelBlock,
    /loadingNotice=\{isHistoryLoading && messages\.length === 0 \? \(/,
    "the text transcript should keep deriving its empty-history loading notice from isHistoryLoading and the current message list",
  );
  assert.match(
    textModePanelBlock,
    /t\("home\.syncingConversation"\)/,
    "the history-loading notice should keep using the syncing-conversation translation key",
  );
});
