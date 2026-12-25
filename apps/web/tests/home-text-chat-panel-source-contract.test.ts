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

test("home route keeps the text transcript panel gated to chatMode text with the current loading notice contract", () => {
  const homeRouteSource = readProjectFile("src/routes/index.tsx");
  const textModePanelBlock = readMatchedBlock(
    homeRouteSource,
    /\{chatMode === "text" && \(([\s\S]*?)\n      \)\}/s,
    "Expected the home route to keep a dedicated text-mode transcript panel",
  );

  assert.match(
    textModePanelBlock,
    /<ChatPanelLayout>\s*<CharacterChatTranscript/s,
    "text mode should keep mounting CharacterChatTranscript inside ChatPanelLayout",
  );
  assert.match(
    textModePanelBlock,
    /messages=\{messages\}/,
    "the text transcript should keep receiving messages from the route-level game data",
  );
  assert.match(
    textModePanelBlock,
    /loadingNotice=\{isHistoryLoading && messages\.length === 0 \? \(/,
    "the empty-history loading notice should stay gated by isHistoryLoading and the current message list",
  );
  assert.match(
    textModePanelBlock,
    /t\("home\.syncingConversation"\)/,
    "the loading notice should keep using the syncing-conversation translation key",
  );
});

test("ChatPanelLayout keeps its collapsed-by-default expand close wiring and shared glass-panel shell", () => {
  const chatPanelLayoutSource = readProjectFile("src/components/ChatPanelLayout.tsx");

  assert.match(
    chatPanelLayoutSource,
    /defaultExpanded = false,/,
    "ChatPanelLayout should keep defaultExpanded collapsed by default",
  );
  assert.match(
    chatPanelLayoutSource,
    /const \[isExpanded, setIsExpanded\] = useState\(defaultExpanded\);/,
    "ChatPanelLayout should keep initializing local expansion state from defaultExpanded",
  );
  assert.match(
    chatPanelLayoutSource,
    /const availablePanelHeight = "calc\(var\(--mobile-viewport-height\) - 190px\)";/,
    "ChatPanelLayout should compute available height from the already-visible mobile viewport without subtracting keyboard inset twice",
  );
  assert.match(
    chatPanelLayoutSource,
    /const minimumPanelHeight = "160px";/,
    "ChatPanelLayout should keep a usable minimum transcript height for extreme mobile viewport states",
  );
  assert.match(
    chatPanelLayoutSource,
    /const panelHeight = isExpanded\s*\?\s*`max\(\$\{minimumPanelHeight\}, min\(calc\(100dvh - 190px\), \$\{availablePanelHeight\}\)\)`\s*:\s*`max\(\$\{minimumPanelHeight\}, min\(\$\{collapsedPanelHeight\}, \$\{availablePanelHeight\}\)\)`;/s,
    "ChatPanelLayout should keep collapsed and expanded semantics while clamping heights to visible viewport with a usable floor",
  );
  assert.match(
    chatPanelLayoutSource,
    /className=\{`fixed inset-x-0 bottom-\[calc\(86px\+var\(--keyboard-inset-bottom\)\)\] z-\[60\] flex flex-col pointer-events-none transition-all duration-300 h-\[var\(--chat-panel-height\)\]/,
    "ChatPanelLayout should keep the keyboard-aware bottom offset and apply the computed keyboard-aware height",
  );
  assert.match(
    chatPanelLayoutSource,
    /<LiquidGlass onClick=\{\(\) => setIsExpanded\(!isExpanded\)\}>\s*\{isExpanded \? <ChevronDown size=\{16\} \/> : <ChevronUp size=\{16\} \/>\}\s*<\/LiquidGlass>/s,
    "the expand button should keep toggling isExpanded and swapping the ChevronDown/ChevronUp icons",
  );
  assert.match(
    chatPanelLayoutSource,
    /<ChatHistoryGlassPanel\s+className="h-full"\s+overlay=\{onClose \? \(/s,
    "ChatPanelLayout should keep rendering ChatHistoryGlassPanel with the optional overlay slot",
  );
  assert.match(
    chatPanelLayoutSource,
    /onClick=\{onClose\}/,
    "the overlay close button should keep forwarding the optional onClose handler directly",
  );
  assert.match(
    chatPanelLayoutSource,
    /<X size=\{14\} strokeWidth=\{2\.5\} \/>/,
    "the overlay close button should keep the current X icon sizing and stroke width",
  );
});

test("CharacterChatTranscript keeps auto-scroll anchored to messagesEndRef and renders mapped messages, typing message, and trailing sentinel", () => {
  const transcriptSource = readProjectFile("src/components/CharacterChatTranscript.tsx");
  const effectBlock = readMatchedBlock(
    transcriptSource,
    /useEffect\(\(\) => \{([\s\S]*?)\}, \[messages, typingMessage\]\);/s,
    "Expected CharacterChatTranscript to keep a dedicated auto-scroll effect",
  );

  assert.match(
    transcriptSource,
    /const messagesEndRef = useRef<HTMLDivElement \| null>\(null\);/,
    "CharacterChatTranscript should keep a dedicated end-of-list ref",
  );
  assert.match(
    effectBlock,
    /messagesEndRef\.current\?\.scrollIntoView\(\{ behavior: "smooth", block: "end" \}\);/,
    "CharacterChatTranscript should keep smooth scrolling the trailing sentinel into view",
  );
  assert.match(
    transcriptSource,
    /\{messages\.map\(\(message\) => \(\s*<ChatBubble key=\{message\.id\} message=\{message\} \/>\s*\)\)\}/s,
    "CharacterChatTranscript should keep rendering mapped ChatBubble rows keyed by message id",
  );
  assert.match(
    transcriptSource,
    /\{typingMessage \? <ChatBubble message=\{typingMessage\} \/> : null\}/,
    "CharacterChatTranscript should keep rendering the optional typing message bubble after the mapped messages",
  );
  assert.match(
    transcriptSource,
    /<div ref=\{messagesEndRef\} \/>/,
    "CharacterChatTranscript should keep rendering the trailing scroll sentinel div",
  );
});
