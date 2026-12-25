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

test("chat mode context persists the home chat mode through localStorage-backed initialization and updates", () => {
  const source = readProjectFile("src/contexts/ChatModeContext.tsx");

  assert.match(
    source,
    /const CHAT_MODE_STORAGE_KEY = "anify-home-chat-mode";/,
    "chat mode persistence should keep using the dedicated home chat mode storage key",
  );
  assert.match(
    source,
    /const \[chatMode, setChatModeState\] = React\.useState<ChatMode>\(readPersistedChatMode\);/,
    "ChatModeProvider should bootstrap its state from the persisted chat mode initializer",
  );
  assert.match(
    source,
    /React\.useEffect\(\(\) => \{[\s\S]*persistChatMode\(chatMode\);[\s\S]*\}, \[chatMode\]\);/s,
    "ChatModeProvider should persist chat mode updates through a dedicated effect",
  );
  assert.match(
    source,
    /window\.localStorage\.getItem\(CHAT_MODE_STORAGE_KEY\)/,
    "the persisted initializer should read from localStorage using the shared storage key",
  );
  assert.match(
    source,
    /window\.localStorage\.setItem\(CHAT_MODE_STORAGE_KEY, mode\)/,
    "the persistence helper should write the current chat mode back to localStorage",
  );
});
