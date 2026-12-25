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

function readMenuArrayBlock(source: string, variableName: string): string {
  const startMarker = `const ${variableName}: Array<{ key: string; icon: typeof BookUser; label: string; action: () => void; id?: string }> = [`;
  const startIndex = source.indexOf(startMarker);

  assert.notEqual(startIndex, -1, `Expected ${variableName} to remain an explicit typed menu array in the home route`);

  const blockStart = startIndex + startMarker.length;
  const blockEnd = source.indexOf("\n  ];", blockStart);

  assert.notEqual(blockEnd, -1, `Expected ${variableName} to end with the shared array terminator`);

  return source.slice(blockStart, blockEnd);
}

function assertContactsEntry(block: string, description: string): void {
  assert.match(
    block,
    /\{ key: "contacts", icon: BookUser, label: t\("home\.menu\.contacts"\), action: \(\) => setShowContacts\(true\) \}/,
    `${description} should keep the contacts entry wired to setShowContacts(true)`,
  );
  assert.equal(
    (block.match(/key: "contacts"/g) ?? []).length,
    1,
    `${description} should keep exactly one contacts entry`,
  );
}

test("home route keeps local contacts-modal state, contacts menu entries, and mount-close wiring", () => {
  const homeRouteSource = readProjectFile("src/routes/index.tsx");
  const normalModeMenuItemsBlock = readMenuArrayBlock(homeRouteSource, "normalModeMenuItems");
  const voiceModeMenuItemsBlock = readMenuArrayBlock(homeRouteSource, "voiceModeMenuItems");
  const textModeMenuItemsBlock = readMenuArrayBlock(homeRouteSource, "textModeMenuItems");

  assert.match(
    homeRouteSource,
    /const \[showContacts, setShowContacts\] = useState\(false\);/,
    "the home route should keep local showContacts state initialized to false",
  );
  assertContactsEntry(normalModeMenuItemsBlock, "normalModeMenuItems");
  assertContactsEntry(voiceModeMenuItemsBlock, "voiceModeMenuItems");
  assertContactsEntry(textModeMenuItemsBlock, "textModeMenuItems");
  assert.match(
    homeRouteSource,
    /\{showContacts && \(\s*<ContactsModal onClose=\{\(\) => setShowContacts\(false\)\} \/>\s*\)\}/s,
    "the home route should keep gating ContactsModal by showContacts and close it via setShowContacts(false)",
  );
});

test("ContactsModal keeps store wiring, mount auto-scroll centering, and overlay shell props", () => {
  const contactsModalSource = readProjectFile("src/components/ContactsModal.tsx");
  const scrollEffectBlock = readMatchedBlock(
    contactsModalSource,
    /useEffect\(\(\) => \{([\s\S]*?)\}, \[characters\.length\]\);/s,
    "Expected ContactsModal to keep a dedicated mount auto-scroll effect",
  );

  assert.match(
    contactsModalSource,
    /const \{ characters: worldCharacters \} = useAllCharacters\(\);/,
    "ContactsModal should keep reading world characters from useAllCharacters",
  );
  assert.match(
    contactsModalSource,
    /worldCharacters\.filter\(\(character\) => !!character\.codexPluginId\)/,
    "ContactsModal should expose only characters backed by role plugin metadata",
  );
  assert.match(
    contactsModalSource,
    /const \{ activeCharacterId, setActiveCharacter \} = useCharacterStore\(\);/,
    "ContactsModal should keep reading activeCharacterId and setActiveCharacter from useCharacterStore",
  );
  assert.match(
    contactsModalSource,
    /const activeCardRef = useRef<HTMLDivElement>\(null\);/,
    "ContactsModal should keep a dedicated ref for the active character card",
  );
  assert.match(
    contactsModalSource,
    /const scrollContainerRef = useRef<HTMLDivElement>\(null\);/,
    "ContactsModal should keep a dedicated ref for the scroll container",
  );
  assert.match(
    scrollEffectBlock,
    /if \(characters\.length > 0 && activeCardRef\.current && scrollContainerRef\.current\) \{/,
    "the mount auto-scroll effect should stay gated by characters.length, activeCardRef.current, and scrollContainerRef.current",
  );
  assert.match(
    scrollEffectBlock,
    /requestAnimationFrame\(\(\) => \{/,
    "the mount auto-scroll effect should keep wrapping scroll work in requestAnimationFrame",
  );
  assert.match(
    scrollEffectBlock,
    /container\.scrollTop = cardTop - \(containerHeight - cardHeight\) \/ 2;/,
    "the mount auto-scroll effect should keep centering the active card inside the scroll container",
  );
  assert.match(
    contactsModalSource,
    /const handleSelectContact = \(characterId: string\) => \{\s*setActiveCharacter\(characterId\);\s*onClose\(\);\s*\};/s,
    "selecting a contact should keep setting the active character before closing the modal",
  );
  assert.match(
    contactsModalSource,
    /<GameOverlayPanel\s+onClose=\{onClose\}\s+title=\{t\("overlay\.contacts\.title"\)\}\s+widthClass="w-\[95vw\] max-w-\[800px\]"\s*>/s,
    "ContactsModal should keep the current GameOverlayPanel shell contract",
  );
  assert.match(
    contactsModalSource,
    /\{characters\.map\(\(character\) => \(\s*<CharacterCard/s,
    "ContactsModal should keep driving the contact grid from characters.map",
  );
});

test("ContactsModal keeps card click selection, selected-card ref wiring, and isSelected-gated checkmark", () => {
  const contactsModalSource = readProjectFile("src/components/ContactsModal.tsx");

  assert.match(
    contactsModalSource,
    /onClick=\{\(\) => onSelect\(character\.id\)\}/,
    "CharacterCard should keep forwarding clicks through onSelect(character.id)",
  );
  assert.match(
    contactsModalSource,
    /isSelected=\{activeCharacterId === character\.id\}/,
    "ContactsModal should keep deriving CharacterCard selected state from the active character id",
  );
  assert.match(
    contactsModalSource,
    /cardRef=\{activeCharacterId === character\.id \? activeCardRef : undefined\}/,
    "only the selected character card should keep receiving activeCardRef",
  );
  assert.match(
    contactsModalSource,
    /\{isSelected && \(\s*<div className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-pink-500 shadow-\[0_0_8px_rgba\(244,114,182,0\.8\)\]">/s,
    "the selected-state checkmark should remain gated by isSelected",
  );
});
