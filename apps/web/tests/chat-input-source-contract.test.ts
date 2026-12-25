import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const chatInputSource = readFileSync(new URL("../src/components/ChatInput.tsx", import.meta.url), "utf8");

function readMatchedBlock(source: string, pattern: RegExp, description: string): string {
  const match = source.match(pattern);
  assert.ok(match, description);
  return match[1];
}

test("ChatInput keeps the current text-send props plus controlled and uncontrolled send branching", () => {
  const propsBlock = readMatchedBlock(
    chatInputSource,
    /interface ChatInputProps \{([\s\S]*?)\n\}/s,
    "Expected ChatInput to keep its public props interface",
  );
  const handleSendBlock = readMatchedBlock(
    chatInputSource,
    /const handleSend = \(\) => \{([\s\S]*?)\n  \};/s,
    "Expected ChatInput to keep a dedicated handleSend helper",
  );

  assert.match(propsBlock, /mode\?: "text" \| "voice";/, "ChatInput should keep exposing text and voice modes");
  assert.match(propsBlock, /value\?: string;/, "ChatInput should keep exposing the optional controlled value prop");
  assert.match(propsBlock, /onChange\?: \(value: string\) => void;/, "ChatInput should keep exposing the optional controlled onChange prop");
  assert.match(propsBlock, /onSend\?: \(\) => void;/, "ChatInput should keep exposing the optional controlled onSend prop");
  assert.match(
    propsBlock,
    /onSendMessage\?: \(message: string\) => void;/,
    "ChatInput should keep exposing the optional uncontrolled onSendMessage prop for the homepage",
  );
  assert.match(
    chatInputSource,
    /const \[internalValue, setInternalValue\] = useState\(""\);/,
    "uncontrolled ChatInput should keep local internalValue state",
  );
  assert.match(
    chatInputSource,
    /const isControlled = controlledValue !== undefined;/,
    "ChatInput should keep deriving controlled mode from value !== undefined",
  );
  assert.match(
    chatInputSource,
    /const inputValue = isControlled \? controlledValue : internalValue;/,
    "ChatInput should keep routing the input value through the controlled-or-internal split",
  );
  assert.match(
    chatInputSource,
    /const setInputValue = isControlled \? controlledOnChange! : setInternalValue;/,
    "ChatInput should keep routing writes through either onChange or internal state",
  );
  assert.match(
    chatInputSource,
    /const canSend = !disabled && inputValue\.trim\(\)\.length > 0;/,
    "ChatInput should keep trimming inputValue before enabling send",
  );
  assert.match(handleSendBlock, /if \(!canSend\) return;/, "ChatInput should keep bailing out when canSend is false");
  assert.match(
    handleSendBlock,
    /if \(isControlled\) \{\s*onSend\?\.\(\);\s*\} else \{\s*onSendMessage\?\.\(inputValue\.trim\(\)\);\s*setInternalValue\(""\);\s*\}/s,
    "ChatInput should keep onSend() for controlled mode and trimmed onSendMessage() plus clear for uncontrolled home mode",
  );
});

test("ChatInput keeps text input change, Enter submit, and send button wiring anchored to canSend", () => {
  const textInputBlock = readMatchedBlock(
    chatInputSource,
    /const textInput = \(([\s\S]*?)\n  \);/s,
    "Expected ChatInput to keep a dedicated textInput branch",
  );

  assert.match(
    textInputBlock,
    /onChange=\{\(e\) => setInputValue\(e\.target\.value\)\}/,
    "the text input should keep forwarding typed characters through setInputValue",
  );
  assert.match(
    textInputBlock,
    /autoComplete="off"[\s\S]*?id="anify-chat-message"[\s\S]*?name="message"/,
    "the chat field should expose stable browser form metadata without enabling message autofill",
  );
  assert.match(
    textInputBlock,
    /onKeyDown=\{\(e\) => \{\s*if \(e\.key === "Enter" && !e\.shiftKey\) \{\s*e\.preventDefault\(\);\s*handleSend\(\);\s*\}\s*\}\}/s,
    "pressing Enter without Shift should keep preventing default and invoking handleSend",
  );
  assert.match(
    textInputBlock,
    /aria-label=\{t\("adventure\.input\.sendAria"\)\}/,
    "the send button should keep using the translated send aria label",
  );
  assert.match(
    textInputBlock,
    /disabled=\{!canSend\}/,
    "the send button should stay disabled whenever canSend is false",
  );
  assert.match(
    textInputBlock,
    /onClick=\{handleSend\}/,
    "the send button should keep dispatching through handleSend",
  );
  assert.match(
    textInputBlock,
    /type="button"/,
    "the send button should keep opting out of implicit form submission",
  );
  assert.match(
    textInputBlock,
    /<Send\s+size=\{24\}\s+strokeWidth=\{2\}/s,
    "the send affordance should keep the current Send icon size and stroke width",
  );
});

test("ChatInput keeps the current voice placeholder state, branch selection, and bottom-inset contract", () => {

  assert.match(
    chatInputSource,
    /\/\/ Voice mode state/,
    "the shared ChatInput should keep the dedicated voice placeholder state section",
  );
  assert.match(
    chatInputSource,
    /const \[isMicMuted, setIsMicMuted\] = useState\(false\);/,
    "the voice branch should keep local mic-muted state for the placeholder mute toggle",
  );
  assert.match(
    chatInputSource,
    /const \[isVoiceActive\] = useState\(false\);/,
    "the voice branch should keep the placeholder voice-active state pinned to false",
  );
  assert.match(
    chatInputSource,
    /const \[showVoiceDevNotice, setShowVoiceDevNotice\] = useState\(false\);/,
    "the voice branch should keep a dedicated dev-notice visibility state",
  );
  assert.match(
    chatInputSource,
    /const voiceInput = \(/,
    "ChatInput should keep a dedicated voiceInput branch separate from textInput",
  );
  assert.match(
    chatInputSource,
    /const content = mode === "text" \? textInput : voiceInput;/,
    "content selection should keep routing text mode to textInput and voice mode to voiceInput",
  );
  assert.match(
    chatInputSource,
    /const contentWithBottomInset = bottomInset \? \(\s*<div className="w-full mobile-keyboard-padding">\{content\}<\/div>\s*\) : content;/s,
    "the shared bottom inset wrapper should keep wrapping the currently selected content when bottomInset is enabled",
  );
  assert.match(
    chatInputSource,
    /data-testid="chat-input-root"/,
    "ChatInput should expose a stable root test id for keyboard-aware mobile layout checks",
  );
});

test("ChatInput keeps the current voice waveform button, mic mute toggle, and icon swap contract", () => {
  const voiceInputBlock = readMatchedBlock(
    chatInputSource,
    /const voiceInput = \(([\s\S]*?)\n  \);/s,
    "Expected ChatInput to keep a dedicated voiceInput branch",
  );

  assert.match(
    voiceInputBlock,
    /<LiquidGlass\s+className="flex-1"\s+fullWidth\s+padding="12px 16px"\s+onClick=\{\(\) => setShowVoiceDevNotice\(true\)\}\s+backgroundColor=\{isVoiceActive \? "rgba\(34, 197, 94, 0.3\)" : undefined\}\s*>/s,
    "the waveform affordance should stay a full-width LiquidGlass button that only opens the dev notice and colors by isVoiceActive",
  );
  assert.match(
    voiceInputBlock,
    /<AudioLines\s+size=\{24\}\s+strokeWidth=\{2\}\s+className=\{isVoiceActive \? "text-green-400" : ""\}\s*\/>/s,
    "the waveform button should keep the current AudioLines icon styling tied to isVoiceActive",
  );
  assert.match(
    voiceInputBlock,
    /<LiquidGlass\s+onClick=\{\(\) => setIsMicMuted\(!isMicMuted\)\}\s+backgroundColor=\{isMicMuted \? "rgba\(239, 68, 68, 0.3\)" : undefined\}\s*>/s,
    "the mic affordance should keep toggling isMicMuted and use the red placeholder background only while muted",
  );
  assert.match(
    voiceInputBlock,
    /\{isMicMuted \? \(\s*<MicOff size=\{24\} strokeWidth=\{2\} className="text-red-400" \/>\s*\) : \(\s*<Mic size=\{24\} strokeWidth=\{2\} \/>\s*\)\s*\}/s,
    "the mic affordance should keep swapping between MicOff and Mic icons based on isMicMuted",
  );
});

test("ChatInput keeps the bare and bottom-nav wrappers while duplicating the same voice dev-notice overlay contract", () => {

  assert.match(
    chatInputSource,
    /if \(bare\) \{\s*return \(\s*<>\s*<div className="w-full min-w-0" data-testid="chat-input-root">\{contentWithBottomInset\}<\/div>\s*\{showVoiceDevNotice && \(/s,
    "bare mode should keep a full-width minimum-zero root around contentWithBottomInset before the voice dev-notice gate",
  );
  assert.match(
    chatInputSource,
    /<motion\.nav\s+className="bottom-nav"\s+data-testid="chat-input-root"\s+style=\{\{ paddingBottom: 0, zIndex: 9999 \}\}\s+initial=\{\{ y: 100, opacity: 0 \}\}\s+animate=\{\{ y: 0, opacity: 1 \}\}\s+exit=\{\{ y: 100, opacity: 0 \}\}\s+transition=\{\{ type: "spring", stiffness: 300, damping: 30 \}\}\s*>\s*<div className="flex items-center justify-center gap-3 w-full pl-12 md:pl-0">\s*\{contentWithBottomInset\}\s*<\/div>\s*<\/motion\.nav>/s,
    "non-bare mode should keep the animated bottom-nav wrapper around contentWithBottomInset",
  );

  const overlayMatches = [
    ...chatInputSource.matchAll(
      /<GameOverlayPanel\s+onClose=\{\(\) => setShowVoiceDevNotice\(false\)\}\s+title=\{t\("chat\.voiceDevTitle"\)\}\s+widthClass="w-\[80vw\] max-w-\[360px\]"\s*>\s*<div className="flex flex-col items-center text-center py-4">\s*<div className="w-16 h-16 mb-4 rounded-full bg-emerald-500\/10 flex items-center justify-center">\s*<Phone className="w-8 h-8 text-emerald-400" \/>\s*<\/div>\s*<p className="text-white\/70 text-base leading-relaxed">\s*\{t\("chat\.voiceDevMessage"\)\}\s*<\/p>\s*<\/div>\s*<\/GameOverlayPanel>/gs,
    ),
  ];

  assert.equal(
    overlayMatches.length,
    2,
    "both bare and non-bare branches should keep the same GameOverlayPanel voice dev-notice contract",
  );
});
