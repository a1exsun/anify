// Checks a world against the format in world.ts, which also says what is required, translated and a reference.
import { z } from 'zod';
import { explain, isRecord, join } from './issues.ts';
import { draftWorld, publishedWorld, type FieldMeta } from './world.ts';

export { checkRoom, MAX_MODEL_BYTES, previewIssues } from './check-room.ts';

const MAX_SOURCE_BYTES = 900_000;
/** Shell lets the GM read about 80,000 bytes of a tool result and cuts the middle out of a longer one. */
const MAX_CAMPAIGN_BYTES = 60_000;
/** The flags that Engine sets by itself, on a check, an arrival or an answer to an offer. Any play would complete such a task. */
const ENGINE_FLAG = /^(?:combat-progressed|combat-complication|recovered|clue-found|investigation-cost|action-progressed|action-complication|(?:arrived-|quest-offer-(?:rejected|shelved):).*)$/su;

const bytesOf = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;

export type JsonValue = boolean | null | number | string | JsonValue[] | JsonObject;
export type JsonObject = { [key: string]: JsonValue };
type LocaleSource = { metadata: JsonObject; campaigns: JsonValue[]; documents: JsonObject };
/** A world as Studio edits it. Only `checkWorld` says whether its content has the right form. */
export interface WorldSource { schemaVersion: 1; worldId: string; author: string; locales: Record<'zh' | 'en', LocaleSource> }
type World = z.infer<typeof publishedWorld>;

function shapeIssues(input: unknown, publication: boolean): string[] {
  const issues = (publication ? publishedWorld : draftWorld).safeParse(input).error?.issues ?? [];
  if (!publication && issues.some(({ code }) => code === 'unrecognized_keys')) {
    // A draft may hold fields that nobody knows. Zod skips some checks around them, so check again without them.
    const known = structuredClone(input);
    for (const issue of issues) {
      if (issue.code !== 'unrecognized_keys') continue;
      const holder = issue.path.reduce<unknown>((value, key) => (value as Record<PropertyKey, unknown>)[key], known);
      for (const key of issue.keys) delete (holder as Record<string, unknown>)[key];
    }
    return shapeIssues(known, false);
  }
  return explain(issues, input, 'world');
}

/** The schema without its optional and nullable layers. */
function open(schema: unknown) {
  let optional = false;
  while (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable) {
    schema = schema.unwrap();
    optional = true;
  }
  return { schema, optional, meta: (schema instanceof z.ZodType ? schema.meta() ?? {} : {}) as FieldMeta };
}

/** Every value that the format describes, with the records around it, the nearest first. */
function* fields(field: unknown, value: unknown, path: string, around: Record<string, unknown>[] = []): Generator<{ value: unknown; path: string; around: Record<string, unknown>[]; optional: boolean; meta: FieldMeta }> {
  const { schema, optional, meta } = open(field);
  if (schema instanceof z.ZodObject && isRecord(value)) {
    for (const [key, child] of Object.entries(schema.shape)) yield* fields(child, value[key], join(path, key), [value, ...around]);
  } else if (schema instanceof z.ZodArray && Array.isArray(value)) {
    for (const [index, entry] of value.entries()) yield* fields(schema.element, entry, join(path, index, entry), around);
  } else yield { value, path, around, optional, meta };
}

const idsOf = (...lists: unknown[]) => new Set(lists.flatMap((list) => Array.isArray(list) ? list.filter(isRecord).map(({ id }) => id) : []));

/** The references that are missing or lead nowhere. Works for incomplete drafts too. */
export function referenceIssues(source: WorldSource): string[] {
  const issues: string[] = [];
  for (const [locale, { metadata, campaigns }] of Object.entries(source.locales)) {
    const world = metadata.world as Partial<World['locales']['zh']['metadata']['world']> | undefined;
    const lists: Record<string, Set<unknown>> = {
      ...Object.fromEntries(Object.entries(metadata).map(([key, list]) => [key, idsOf(list)])),
      campaigns: idsOf(campaigns),
      catalog: idsOf(metadata.items, metadata.equipment),
    };
    // The prologue also hands out things that no catalog lists.
    const given = new Set(world?.prologue?.steps?.flatMap(({ effects }) => effects?.items?.map(({ itemId }) => itemId) ?? []));
    for (const { value, path, around, optional, meta: { refersTo } } of fields(publishedWorld.shape.locales.shape.zh, source.locales[locale as 'zh'], `locales.${locale}`)) {
      const target = typeof refersTo === 'object' ? refersTo[String(around[0]?.type)] : refersTo;
      if (!target) continue;
      if (value === undefined || value === null || value === '') {
        if (!optional || typeof refersTo === 'object') issues.push(`${path} requires a reference ID`);
        continue;
      }
      const known = target === 'tasks' ? idsOf(around[1]?.tasks) : lists[target];
      if (!known?.has(value) && !(target === 'catalog' && path.includes('.prologue.') && given.has(String(value)))) issues.push(`${path} references unknown ID ${String(value)}`);
    }
  }
  return issues;
}

/** Text may differ between the languages, and a publication needs it in both. Everything else must be the same. */
function compare(field: unknown, zh: unknown, en: unknown, path: string, publication: boolean): string[] {
  const { schema, optional, meta } = open(field);
  const different = [`${path} must be the same in both languages`];
  if (meta.translated) {
    const written = [zh, en].filter((value) => typeof value === 'string' && value.trim()).length;
    return publication && (written === 1 || (written === 0 && !optional)) ? [`${path} requires both Chinese and English`] : [];
  }
  if (Array.isArray(zh) && Array.isArray(en)) {
    const element = schema instanceof z.ZodArray ? schema.element : undefined;
    if (zh.length !== en.length && !open(element).meta.translated) return [`${path} must have the same number of entries in both languages`];
    return Array.from({ length: Math.max(zh.length, en.length) }, (_, index) => compare(element, zh[index], en[index], join(path, index, zh[index]), publication)).flat();
  }
  if (isRecord(zh) && isRecord(en)) {
    const keys = [...new Set([...Object.keys(zh), ...Object.keys(en)])];
    if (schema instanceof z.ZodRecord) return keys.every((key) => key in zh && key in en) ? [] : different;
    if (!(schema instanceof z.ZodObject)) return keys.flatMap((key) => compare(undefined, zh[key], en[key], join(path, key), publication));
    // What the format does not know cannot be published, so it need not match either.
    return keys.filter((key) => key in schema.shape || schema.def.catchall instanceof z.ZodNumber)
      .flatMap((key) => compare(schema.shape[key], zh[key], en[key], join(path, key), publication));
  }
  return zh === en ? [] : different;
}

/** What differs between the languages and, for a publication, what is not translated. */
export const languageIssues = ({ locales: { zh, en } }: WorldSource, publication: boolean): string[] =>
  compare(publishedWorld.shape.locales.shape.zh, zh, en, '', publication);

/** The entries that wait for each other in a circle, or for such an entry. */
// shortcut: goes through the list once for each link of its longest chain, sort it topologically when lists have thousands of entries
function blockedIds<T extends { id: string }>(entries: T[], prerequisites: (entry: T) => string[] | undefined): string[] {
  const ids = new Set(entries.map(({ id }) => id));
  const blocked = entries.filter((entry) => prerequisites(entry)?.some((id) => ids.has(id)));
  return blocked.length === entries.length ? [...ids] : blockedIds(blocked, prerequisites);
}

/** Whether the world can be played. Everything here but the names is the same in both languages. */
function ruleIssues({ worldId, locales: { zh: { metadata, campaigns }, en } }: World): string[] {
  const issues: string[] = [];
  const { world, areas, realms } = metadata;
  for (const { id, health, experience, gold } of metadata.enemies) {
    // Without health, or with negative experience, no player could win the battle. Negative gold would leave them in debt.
    if (health <= 0) issues.push(`metadata.enemies["${id}"].health must be above 0`);
    if (experience < 0) issues.push(`metadata.enemies["${id}"].experience must not be negative`);
    if (gold < 0) issues.push(`metadata.enemies["${id}"].gold must not be negative`);
  }
  // Web splits a group chat by the names of those who speak, so a name must belong to one of them.
  const speakers = new Map<string, string>();
  for (const [index, { id, codexPluginId, name, aliases = [] }] of metadata.characters.entries()) {
    if (!codexPluginId) continue;
    for (const spoken of new Set([name, en.metadata.characters[index]!.name, ...aliases].map((value) => value.trim().toLowerCase()))) {
      const other = speakers.get(spoken);
      if (other) issues.push(`metadata.characters["${id}"] shares the name "${spoken}" with "${other}", so nobody could tell who speaks`);
      speakers.set(spoken, id);
    }
  }
  const sold = new Set(areas.flatMap(({ shopItemIds }) => shopItemIds ?? []));
  for (const { id, price } of metadata.items) if (sold.has(id) && price === undefined) issues.push(`metadata.items["${id}"].price is required, because a shop sells it`);
  for (const { id, objectives, completionConditions } of metadata.quests) {
    if (completionConditions?.length) continue;
    const custom = objectives.find(({ type }) => type === 'custom');
    if (objectives.length && !custom) continue;
    const reason = custom ? `nothing else shows when the custom objective "${custom.id}" is done` : 'the quest has no objectives either and could never end';
    issues.push(`metadata.quests["${id}"].completionConditions needs at least one condition, because ${reason}. For a step of the story, add {"type":"flag_set","target":"<flag>"}; the game master sets that flag${custom ? '' : '. Or add an objective of the type kill, collect, talk or explore'}`);
  }
  for (const [path, blocked] of [
    ['metadata.quests', blockedIds(metadata.quests, ({ prerequisites }) => prerequisites)],
    ['campaigns', blockedIds(campaigns, ({ prerequisiteCampaignIds }) => prerequisiteCampaignIds)],
    ...campaigns.map(({ id, tasks }) => [`campaigns["${id}"].tasks`, blockedIds(tasks, ({ prerequisiteTaskIds }) => prerequisiteTaskIds)] as const),
  ] as const) if (blocked.length) issues.push(`${path} contains a prerequisite cycle; blocked IDs: ${blocked.join(', ')}`);

  for (const [locale, list] of [['zh', campaigns], ['en', en.campaigns]] as const) {
    for (const campaign of list) {
      const bytes = bytesOf(campaign);
      if (bytes > MAX_CAMPAIGN_BYTES) issues.push(`locales.${locale}.campaigns["${campaign.id}"] is ${bytes} bytes; maximum is ${MAX_CAMPAIGN_BYTES}, because the game master could not read all of it`);
    }
  }
  for (const { id, tasks } of campaigns) {
    for (const { id: taskId, completionFlagKey: key } of tasks) {
      const path = `campaigns["${id}"].tasks["${taskId}"].completionFlagKey`;
      if (!key || key !== key.trim()) issues.push(`${path} must be a name without spaces around it`);
      else if (ENGINE_FLAG.test(key)) issues.push(`${path} must not be "${key}", because Engine sets that flag by itself`);
    }
  }

  // The prologue starts in a town without a shop that only leads into its area, and ends in the one other town there.
  const origin = areas.find(({ id }) => id === world.prologue?.originAreaId);
  const area = areas.find(({ id }) => id === world.prologue?.areaId);
  if (origin && area) {
    const path = 'metadata.world.prologue';
    if (origin.type !== 'town' || !origin.unlocked) issues.push(`${path}.originAreaId must reference an unlocked town`);
    if (origin.shopItemIds?.length) issues.push(`${path}.originAreaId must not sell items`);
    if (area.type !== 'adventure' || !area.unlocked) issues.push(`${path}.areaId must reference an unlocked adventure area`);
    if (origin.connectedAreas.join() !== area.id || !area.connectedAreas.includes(origin.id)) issues.push(`${path}: the origin town must connect only to the adventure area, in both directions`);
    if (areas.filter(({ id, type, unlocked }) => id !== origin.id && type === 'town' && unlocked && area.connectedAreas.includes(id)).length !== 1) issues.push(`${path}.areaId must connect to exactly one other unlocked town for completion`);
  }
  for (const [index, { effects }] of world.prologue?.steps.entries() ?? []) {
    const path = `metadata.world.prologue.steps[${index}].effects`;
    const last = index === world.prologue!.steps.length - 1;
    if (last !== Boolean(effects?.end)) issues.push(last ? `${path}.end is required in the last step` : `${path}.end belongs only in the last step`);
    if (effects?.battle && Object.keys(effects).length > 1) issues.push(`${path}.battle must be the only effect of its step`);
  }
  if (world.prologue) return issues;

  // As Engine places a new save: the starting town must lead into an adventure and back.
  const areaOf = (realm?: typeof realms[number]) => areas.find(({ id }) => id === realm?.defaultAreaId);
  const entry = areaOf(realms.find(({ id }) => id === worldId))
    ?? areaOf(realms.find((realm) => realm.accessible && areaOf(realm)))
    ?? areas.find(({ type }) => type === 'town')
    ?? areas[0];
  if (!entry) issues.push('metadata.areas: a playable world needs a starting town and an adventure area');
  else if (entry.type !== 'town' || !entry.unlocked || !areas.some(({ id, type, unlocked, connectedAreas }) =>
    type === 'adventure' && unlocked && entry.connectedAreas.includes(id) && connectedAreas.includes(entry.id))) {
    issues.push(`metadata.areas["${entry.id}"]: new games start here, so it must be an unlocked town connected in both directions to an unlocked adventure area`);
  }
  return issues;
}

/** What is wrong with a world, or nothing. Each group of checks relies on the ones before it. */
export function checkWorld(source: unknown, { publication }: { publication: boolean }): string[] {
  const bytes = bytesOf(source);
  const checks = [
    () => bytes > MAX_SOURCE_BYTES ? [`source is ${bytes} bytes; maximum is ${MAX_SOURCE_BYTES}`] : [],
    () => shapeIssues(source, publication),
    () => publication ? referenceIssues(source as WorldSource) : [],
    () => languageIssues(source as WorldSource, publication),
    () => publication ? ruleIssues(source as World) : [],
  ];
  for (const check of checks) {
    const issues = check();
    if (issues.length > 0) return issues;
  }
  return [];
}

export function createEmptyWorldSource(worldId: string, name: string): WorldSource {
  const locale = (): LocaleSource => ({
    metadata: {
      world: { id: worldId, name, description: '', version: '1.0.0', type: 'campaign', available: false },
      areas: [], characters: [], outfits: [], starterKit: { enabled: false, grants: [] }, equipment: [],
      items: [], quests: [], enemies: [], grimoire: [], realms: [], regions: [],
    },
    campaigns: [],
    documents: {},
  });
  return { schemaVersion: 1, worldId, author: '', locales: { zh: locale(), en: locale() } };
}
