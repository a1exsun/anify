// The format of a world, written once. Every app takes its types from here, and Studio checks drafts and publications with it.
import { z } from 'zod';
import { ASSET_HINT, isWrongAsset, type AssetKind } from './asset.ts';
import { author, draftAuthor, MODULE_ID, MODULE_ID_HINT } from './room.ts';
import { TRIAL } from './trial.ts';

export { ASSET_HINT, isAssetPath, isPicturePath, isWrongAsset, type AssetKind } from './asset.ts';

type List = 'areas' | 'characters' | 'items' | 'equipment' | 'quests' | 'enemies' | 'grimoire' | 'realms' | 'regions' | 'campaigns';
/** What a reference points to: an entry of a list, of `items` and `equipment` together, or of the tasks beside it. */
type Target = List | 'catalog' | 'tasks';

/** What the checks need to know about a field, beyond its kind. */
export interface FieldMeta {
  /** Written once for each language. Every other value must be the same in both. */
  translated?: true;
  /** A map says it by the `type` of the same record. A type that is not in it refers to nothing. */
  refersTo?: Target | Partial<Record<string, Target>>;
}

const text = z.string();
const word = text.refine((value) => value.trim() !== '', 'must not be empty');
const words = z.array(word).refine((values) => new Set(values).size === values.length, 'contains duplicates');
const translated = text.meta({ translated: true } satisfies FieldMeta);
/** The commands of Engine separate their words with spaces, so no ID may contain one. */
const reference = text.regex(/^\S*$/, 'must be an ID without spaces, for example old-lamp');
const id = reference.refine((value) => value !== '', 'must not be empty');
/** What a condition or an objective is about: by its type an ID, which must exist, or the name of a flag, which may contain spaces. */
const target = text.refine((value) => value === value.trim(), 'must not have spaces around it');
/** Drafts may leave a reference empty. */
const ref = (refersTo: FieldMeta['refersTo'], value = reference) => value.meta({ refersTo } satisfies FieldMeta);
const refs = (refersTo: Target) => z.array(ref(refersTo, id))
  .refine((ids) => new Set(ids).size === ids.length, 'contains duplicate IDs');
const asset = (kind: AssetKind) => text.refine((value) => !isWrongAsset(value, kind), ASSET_HINT);
const [image, icon, rig] = [asset('image'), asset('icon'), asset('rig')];
const number = z.number();
const integer = z.int();
const count = integer.positive();
const position = { mapX: number, mapY: number };
const fogState = z.enum(['hidden', 'partial', 'clear']).optional();
const resource = z.enum(['hp', 'mp', 'sp']);
const operator = z.enum(['>=', '<=', '==', '>']);
const itemType = z.enum(['weapon', 'armor', 'accessory', 'helm', 'boots', 'gloves', 'consumable', 'material', 'quest', 'other']);
const rarity = z.enum(['common', 'uncommon', 'rare', 'epic', 'legendary']);

const condition = z.discriminatedUnion('type', [
  z.strictObject({ type: z.enum(['in_battle', 'in_field', 'target_required', 'target_alive', 'cooldown_ready']) }),
  z.strictObject({ type: z.literal('stat_compare'), stat: z.enum(['hp', 'maxHp', 'mp', 'maxMp', 'sp', 'maxSp', 'level']), operator, value: number }),
  z.strictObject({ type: z.literal('flag_required'), flag: text, expected: z.boolean().optional() }),
  z.strictObject({ type: z.literal('resource_enough'), resource, amount: number.nonnegative() }),
]);
const effect = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('damage'), amount: number.positive(), damageType: z.enum(['physical', 'magical']), includeAttackScaling: z.boolean().optional() }),
  z.strictObject({ type: z.literal('heal'), amount: number.positive(), resource: resource.optional() }),
  z.strictObject({ type: z.literal('resource_delta'), resource, amount: number }),
  z.strictObject({ type: z.literal('set_flag'), flag: text, value: z.boolean() }),
]);
const action = z.strictObject({
  target: z.enum(['self', 'enemy_single', 'enemy_all', 'none']),
  conditions: z.array(condition),
  effects: z.array(effect),
  cooldownTurns: integer.nonnegative().optional(),
});
const reward = z.strictObject({
  type: z.enum(['exp', 'gold', 'item', 'equipment', 'skill']),
  id: ref({ item: 'items', equipment: 'equipment', skill: 'grimoire' }).optional(),
  amount: count,
});
const completionCondition = z.strictObject({
  type: z.enum(['item_acquired', 'stat_condition', 'adventure_completed', 'enemy_defeated', 'flag_set']),
  /** The ID of an item, enemy or area, a field of the player such as "level", or a flag. */
  target: ref({ item_acquired: 'catalog', enemy_defeated: 'enemies', adventure_completed: 'areas' }, target),
  /** For stat_condition, >= when missing. */
  operator: operator.optional(),
  value: number.optional(),
  /** For item_acquired and enemy_defeated, 1 when missing. */
  count: count.optional(),
});
const opening = z.strictObject({ narrative: translated, choices: z.array(translated).length(3) });

/** What Engine does by itself when the player finishes a step of the prologue. */
export const prologueEffects = z.strictObject({
  items: z.array(z.strictObject({ itemId: id, quantity: count, name: translated, description: translated })).optional(),
  gold: count.optional(),
  quest: z.strictObject({
    id,
    name: translated,
    description: translated,
    category: z.enum(['main', 'side']),
    objectives: z.array(z.strictObject({ id, description: translated })),
    rewards: z.array(reward),
    completionConditions: z.array(completionCondition).min(1),
  }).optional(),
  flags: words.optional(),
  /** The illustration of this turn. */
  picture: image.optional(),
  /** From here on the player can keep this memory. */
  memory: z.strictObject({ kind: z.enum(['image', 'video']), asset: image }).optional(),
  /** Only alone in its step. */
  battle: z.strictObject({ enemyId: ref('enemies') }).optional(),
  /** Ends the prologue in the town that is not its origin. */
  end: z.literal(true).optional(),
});

/** The first adventure of every new save, one step in each turn of the player. */
export const prologue = z.strictObject({
  originAreaId: ref('areas'),
  areaId: ref('areas'),
  /** Pictures that the player leafs through before the first scene, each with a sentence. */
  pictures: z.array(z.strictObject({ image, text: translated })).optional(),
  opening,
  /** Background, people and what must never be told, for the game master. */
  guide: translated,
  steps: z.array(z.strictObject({
    /** What happens in this step, for the game master. */
    story: translated,
    /** How to go on, which ends the narration word for word. */
    hint: translated.optional(),
    effects: prologueEffects.optional(),
  })).min(1),
});

/** `record` decides whether an entry must be complete. */
function worldFormat(record: typeof z.strictObject, worldId: z.ZodString, author: z.ZodString) {
  const attributes = record({ perception: number, agility: number, strength: number, intelligence: number, charisma: number }).catchall(number);
  const list = <T extends z.ZodType<{ id?: string }>>(entry: T) => z.array(entry)
    .refine((entries) => new Set(entries.map(({ id }) => id)).size === entries.length, 'contains duplicate ids');
  const locale = z.strictObject({
    metadata: z.strictObject({
      world: z.strictObject({
        id,
        name: word.meta({ translated: true } satisfies FieldMeta),
        description: translated,
        version: word,
        type: z.enum(['campaign', 'sandbox']),
        coverImage: image.optional(),
        /** Whether players see it in the list of worlds and may enter it. */
        available: z.boolean(),
        defaultCharacter: ref('characters').nullish(),
        initialPartyCharacterIds: refs('characters').optional(),
        prologue: prologue.optional(),
        createdAt: text.optional(),
        updatedAt: text.optional(),
      }),
      areas: list(record({
        id,
        name: translated,
        type: z.enum(['town', 'adventure']),
        ...position,
        icon: text,
        dangerLevel: integer,
        levelRange: text.optional(),
        backgroundUrl: image.nullish(),
        /** What a town sells. */
        shopItemIds: refs('items').optional(),
        connectedAreas: refs('areas'),
        unlocked: z.boolean(),
        realmId: ref('realms').nullish(),
        regionId: ref('regions').nullish(),
        encounterEnemyIds: refs('enemies').optional(),
      }).refine(({ type, shopItemIds }) => type === 'town' || !shopItemIds?.length, { path: ['shopItemIds'], error: 'only towns can sell items' })),
      characters: list(record({
        id,
        /** The character of characters/ who speaks for this one. Without it nobody can chat with them. */
        characterId: z.string().regex(MODULE_ID, MODULE_ID_HINT).refine((id) => !id.startsWith(TRIAL), `must not start with ${TRIAL}`).optional(),
        name: translated,
        /** Other names that this character goes by in a group chat, in any language. */
        aliases: words.optional(),
        title: translated.optional(),
        description: translated,
        portrait: image.optional(),
        live2d: rig.optional(),
        /** The figure in battle, seen from the front and from behind. The portrait when missing. */
        battle: z.strictObject({ front: image, back: image }).optional(),
        role: z.enum(['guide', 'companion', 'merchant', 'quest-giver', 'enemy', 'npc']),
        personality: translated.optional(),
        /** Only for the GM, who gets the first 400 characters of this text, of the greeting and of the description. */
        backstory: translated.optional(),
        location: ref('areas').nullish(),
        baseFavorability: number,
        greeting: translated.optional(),
        attributes,
        quests: refs('quests').optional(),
      })),
      outfits: list(record({
        id,
        characterId: ref('characters').nullish(),
        name: translated,
        description: translated,
        thumbnail: image,
        portrait: image.optional(),
        live2d: rig.optional(),
        rarity: z.enum(['common', 'rare', 'epic', 'legendary']),
      })),
      starterKit: z.strictObject({
        enabled: z.boolean(),
        grants: z.array(z.strictObject({ itemId: ref('catalog', id), quantity: count }))
          .refine((grants) => new Set(grants.map(({ itemId }) => itemId)).size === grants.length, 'contains duplicate itemIds'),
      }).refine(({ enabled, grants }) => !enabled || grants.length > 0, { path: ['grants'], error: 'must not be empty when enabled' }),
      equipment: list(record({
        id,
        name: translated,
        type: itemType,
        rarity,
        icon,
        level: integer,
        stats: z.array(z.strictObject({ name: text, value: integer })),
        description: translated,
      })),
      items: list(record({
        id,
        name: translated,
        type: itemType,
        rarity,
        icon,
        description: translated,
        stackable: z.boolean(),
        maxStack: count,
        price: integer.nonnegative().optional(),
        useAction: action.optional(),
      })),
      quests: list(record({
        id,
        name: translated,
        description: translated,
        category: z.enum(['main', 'side']),
        level: integer,
        giver: ref('characters').nullish(),
        location: ref('areas').nullish(),
        objectives: list(record({
          id,
          description: translated,
          type: z.enum(['kill', 'collect', 'talk', 'explore', 'custom']),
          target: ref({ kill: 'enemies', collect: 'catalog', talk: 'characters', explore: 'areas' }, target).nullish(),
          count,
        })),
        rewards: z.array(reward),
        prerequisites: refs('quests').optional(),
        completionConditions: z.array(completionCondition).optional(),
        nextQuest: ref('quests').nullish(),
      })),
      enemies: list(record({
        id,
        name: translated,
        description: translated,
        portrait: image.optional(),
        level: integer,
        health: number,
        attributes,
        abilities: refs('grimoire'),
        drops: z.array(z.strictObject({ itemId: ref('catalog'), chance: number.min(0).max(1) })),
        experience: integer,
        gold: integer,
      })),
      /** Abilities of players and enemies. */
      grimoire: list(record({
        id,
        name: translated,
        description: translated,
        icon,
        type: z.enum(['active', 'passive', 'ultimate']),
        element: z.enum(['fire', 'water', 'wind', 'earth', 'light', 'dark', 'neutral']),
        playerLearnable: z.boolean(),
        /** The player learns the skill on reaching this level, if it is active and playerLearnable. Without it, only a quest reward teaches the skill. */
        learnLevel: integer.optional(),
        action: action.optional(),
      })),
      realms: list(record({
        id,
        name: translated,
        description: translated,
        icon,
        fogState,
        accessible: z.boolean(),
        defaultAreaId: ref('areas').nullable(),
        connectedRealms: refs('realms'),
        color: text.regex(/^#[0-9a-f]{6}$/i, 'must be a color such as #7fb8a4').optional(),
        requirements: z.array(translated),
        ...position,
      })),
      regions: list(record({
        id,
        name: translated,
        description: translated.optional(),
        realmId: ref('realms'),
        fogState,
        unlocked: z.boolean(),
        defaultAreaId: ref('areas').nullable(),
        requirements: z.array(translated),
        ...position,
      })),
    }),
    campaigns: list(record({
      id,
      title: translated,
      summary: translated,
      worldview: translated,
      presetStory: translated,
      order: number.optional(),
      prerequisiteCampaignIds: refs('campaigns').optional(),
      presetCharacters: z.array(record({ id: reference.optional(), name: translated, summary: translated, role: translated.optional() })),
      tasks: list(record({
        id,
        title: translated,
        objective: translated,
        locationAreaId: ref('areas'),
        completionFlagKey: text,
        prerequisiteTaskIds: refs('tasks').optional(),
        gmGuidance: translated.optional(),
      })),
    })),
    documents: z.record(text, z.unknown()),
  });
  return z.strictObject({ schemaVersion: z.literal(1), worldId, author, locales: z.strictObject({ zh: locale, en: locale }) })
    .refine(({ worldId: id, locales }) => Object.values(locales).every(({ metadata }) => metadata.world.id === id), { path: ['worldId'], error: 'must equal metadata.world.id in both languages' });
}

/** A world that can be published. Engine finds the ID in the key worlds:<worldId>:published. */
export const publishedWorld = worldFormat(z.strictObject, text.regex(/^[A-Za-z0-9_-]{1,128}$/, 'must be 1-128 letters, digits, hyphens or underscores'), author);
/** The same for a draft, whose entries only need an ID. */
export const draftWorld = worldFormat(((shape: z.core.$ZodShape) => {
  const { id } = shape;
  return z.strictObject({ ...z.strictObject(shape).partial().shape, ...(id && { id }) });
}) as typeof z.strictObject, id, draftAuthor);

export type WorldLocale = z.infer<typeof publishedWorld>['locales']['zh'];
type Metadata = WorldLocale['metadata'];
/** A world in one language as Engine loads it, with its author and its campaigns. */
export interface WorldMetadata extends Metadata { author: string; campaigns?: WorldLocale['campaigns'] }
export type WorldSummary = Pick<Metadata['world'], 'id' | 'name' | 'description' | 'type' | 'coverImage' | 'available'> & { author: string };
export type Prologue = z.infer<typeof prologue>;
export type PrologueEffects = z.infer<typeof prologueEffects>;
export type Area = Metadata['areas'][number];
export type Character = Metadata['characters'][number];
export type Outfit = Metadata['outfits'][number];
export type Item = Metadata['items'][number];
export type Quest = Metadata['quests'][number];
export type Enemy = Metadata['enemies'][number];
export type Ability = Metadata['grimoire'][number];
export type Realm = Metadata['realms'][number];
export type Region = Metadata['regions'][number];
export type Campaign = WorldLocale['campaigns'][number];
export type ActionRule = z.infer<typeof action>;
export type ActionEffect = z.infer<typeof effect>;
export type QuestReward = z.infer<typeof reward>;
export type CompletionCondition = z.infer<typeof completionCondition>;
