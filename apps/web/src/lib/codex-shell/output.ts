import { isAdventureMediaResult, type AdventureMediaResult } from "./adventure-media.ts";

type CheckCardTier = "critical_success" | "success_with_cost" | "failure";
type AdventureOutcome = "success" | "failure" | "retreat";

export type CodexOutputMarker =
  | { type: "ADVENTURE_MEDIA"; payload: AdventureMediaResult }
  | { type: "CHOICES"; payload: [string, string, string] }
  | { type: "BATTLE"; payload: { enemyId: string } }
  | { type: "ADVENTURE_END"; payload: { outcome: AdventureOutcome; flagsSet: string[] } }
  | { type: "ITEM_GIVE"; payload: { itemId: string; quantity: number } }
  | { type: "SYSTEM_MESSAGE"; payload: { tier: CheckCardTier; title: string; description: string } };

export interface ParsedCodexOutput {
  text: string;
  markers: CodexOutputMarker[];
}

export interface CanonicalItemMetadata {
  name: string;
  description?: string;
  icon?: string;
}

export interface ItemGiveProjection extends CanonicalItemMetadata {
  itemId: string;
  quantity: number;
}

const MARKER_LINE = /^\[([A-Z][A-Z_]*):\s*(.+)\]$/u;
const CHECK_CARD_TIERS = new Set<CheckCardTier>(["critical_success", "success_with_cost", "failure"]);
const ADVENTURE_OUTCOMES = new Set<AdventureOutcome>(["success", "failure", "retreat"]);

function isExactRecord(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const recordKeys = Object.keys(value);
  return recordKeys.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isItemGivePayload(payload: unknown): payload is { itemId: string; quantity: number } {
  return isExactRecord(payload, ["itemId", "quantity"])
    && isNonEmptyString(payload.itemId)
    && typeof payload.quantity === "number"
    && Number.isInteger(payload.quantity)
    && payload.quantity > 0;
}

function parseKnownMarker(type: string, payload: unknown): CodexOutputMarker | null {
  if (type === "ADVENTURE_MEDIA" && isAdventureMediaResult(payload)) return { type, payload };

  if (
    type === "CHOICES"
    && Array.isArray(payload)
    && payload.length === 3
    && payload.every(isNonEmptyString)
  ) {
    return { type, payload: payload as [string, string, string] };
  }

  if (type === "BATTLE" && isExactRecord(payload, ["enemyId"]) && isNonEmptyString(payload.enemyId)) {
    return { type, payload: { enemyId: payload.enemyId } };
  }

  if (
    type === "ADVENTURE_END"
    && isExactRecord(payload, ["outcome", "flagsSet"])
    && typeof payload.outcome === "string"
    && ADVENTURE_OUTCOMES.has(payload.outcome as AdventureOutcome)
    && Array.isArray(payload.flagsSet)
    && payload.flagsSet.every(isNonEmptyString)
  ) {
    return {
      type,
      payload: { outcome: payload.outcome as AdventureOutcome, flagsSet: payload.flagsSet },
    };
  }

  if (type === "ITEM_GIVE" && isItemGivePayload(payload)) {
    return { type, payload };
  }

  if (
    type === "SYSTEM_MESSAGE"
    && isExactRecord(payload, ["tier", "title", "description"])
    && typeof payload.tier === "string"
    && CHECK_CARD_TIERS.has(payload.tier as CheckCardTier)
    && isNonEmptyString(payload.title)
    && isNonEmptyString(payload.description)
  ) {
    return {
      type,
      payload: {
        tier: payload.tier as CheckCardTier,
        title: payload.title,
        description: payload.description,
      },
    };
  }

  return null;
}

export function parseCodexOutput(input: string, options: { streaming?: boolean } = {}): ParsedCodexOutput {
  const visibleLines: string[] = [];
  const markers: CodexOutputMarker[] = [];

  const lines = input.replace(/\r\n?/gu, "\n").split("\n");
  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim();
    // Markdown emphasis is presentation around an otherwise complete media
    // receipt. Its JSON still passes the same exact-field and URL validation.
    const mediaLine = /^\*\*(\[ADVENTURE_MEDIA:\s*.+\])\*\*$/u.exec(trimmed)?.[1] ?? trimmed;
    const match = MARKER_LINE.exec(mediaLine);
    if (match) {
      try {
        const marker = parseKnownMarker(match[1], JSON.parse(match[2]));
        if (marker) {
          markers.push(marker);
          continue;
        }
      } catch {
        // An unfinished marker stays hidden until its payload is complete.
      }
    }
    if (options.streaming && index === lines.length - 1 && /^(?:\*\*)?\[/u.test(line.trimStart())) continue;
    visibleLines.push(line);
  }

  return {
    text: visibleLines.join("\n").trim(),
    markers,
  };
}

export function itemMetadataById(
  catalog: ReadonlyArray<CanonicalItemMetadata & { id: string }>,
  saved: ReadonlyArray<CanonicalItemMetadata & { itemId: string }>,
): Map<string, CanonicalItemMetadata> {
  const items = new Map<string, CanonicalItemMetadata>();
  for (const item of catalog) {
    items.set(item.id, { name: item.name, description: item.description, icon: item.icon });
  }
  // GM-created items exist only in the committed save; overflow lands in pendingInventory.
  // shortcut: a dynamic item's card disappears once it leaves the save, persist grant metadata if that matters.
  for (const item of saved) {
    items.set(item.itemId, { name: item.name, description: item.description, icon: item.icon });
  }
  return items;
}

export function resolveItemGiveMarker(
  payload: unknown,
  itemMetadata: ReadonlyMap<string, CanonicalItemMetadata>,
): ItemGiveProjection | null {
  if (!isItemGivePayload(payload)) return null;

  const metadata = itemMetadata.get(payload.itemId);
  const name = metadata?.name.trim();
  if (!metadata || !name) return null;

  const description = metadata.description?.trim() || undefined;
  return {
    itemId: payload.itemId,
    name,
    quantity: payload.quantity,
    description,
    icon: metadata.icon,
  };
}

export interface CharacterReplyBlock {
  speakerName: string;
  text: string;
}

export interface CharacterReplySpeaker {
  id: string;
  aliases: readonly string[];
}

export interface CharacterReplySpeakerBlock {
  speakerId: string;
  text: string;
}

export function splitCharacterReplyBlocksBySpeaker(
  input: string,
  speakers: readonly CharacterReplySpeaker[],
): CharacterReplySpeakerBlock[] {
  if (speakers.length <= 1) {
    if (!speakers[0]) return [];
    const text = input.trim();
    const separator = text.search(/[:：]/u);
    const candidate = separator >= 0 ? text.slice(0, separator).trim().toLocaleLowerCase() : "";
    const hasSpeakerPrefix = speakers[0].aliases.some((alias) => alias.toLocaleLowerCase() === candidate);
    return [{
      speakerId: speakers[0].id,
      text: hasSpeakerPrefix ? text.slice(separator + 1).trim() : text,
    }];
  }

  const speakerIdsByAlias = new Map(
    speakers.flatMap((speaker) => speaker.aliases.map((alias) => [alias.toLocaleLowerCase(), speaker.id] as const)),
  );
  const blocks: CharacterReplySpeakerBlock[] = [];
  let active: CharacterReplySpeakerBlock | null = null;

  for (const line of input.replace(/\r\n?/gu, "\n").split("\n")) {
    const separator = line.search(/[:：]/u);
    const candidate = separator >= 0 ? line.slice(0, separator).trim() : "";
    const speakerId = speakerIdsByAlias.get(candidate.toLocaleLowerCase());
    if (speakerId) {
      if (active?.text.trim()) blocks.push({ ...active, text: active.text.trim() });
      active = { speakerId, text: line.slice(separator + 1).trim() };
      continue;
    }
    if (active) active.text += `${active.text ? "\n" : ""}${line}`;
  }

  if (active?.text.trim()) blocks.push({ ...active, text: active.text.trim() });
  return blocks;
}

export function splitCharacterReplyBlocks(
  input: string,
  expectedSpeakers: readonly string[],
): CharacterReplyBlock[] {
  const namesById = new Map(expectedSpeakers.map((name) => [name, name]));
  return splitCharacterReplyBlocksBySpeaker(
    input,
    expectedSpeakers.map((name) => ({ id: name, aliases: [name] })),
  ).map((block) => ({ speakerName: namesById.get(block.speakerId) ?? block.speakerId, text: block.text }));
}
