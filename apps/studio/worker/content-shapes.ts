import { z } from 'zod'
import { resolveAnifyAssetUrl } from '../src/features/content/asset-url.ts'
import type { WorldSourceSnapshot } from './content-contract.ts'

const text = z.string()
const live2dPath = text.refine((path) => resolveAnifyAssetUrl(path, 'rig') !== null, 'Expected a Live2D rig JSON URL or asset path')
const number = z.number().finite()
const integer = number.int()
const reference = text.nullable()
const ids = z.array(text)
const vector = z.object({ x: number, y: number, z: number })
const resource = z.enum(['hp', 'mp', 'sp'])
const itemType = z.enum(['weapon', 'armor', 'accessory', 'helm', 'boots', 'gloves', 'consumable', 'material', 'quest', 'other'])
const rarity = z.enum(['common', 'uncommon', 'rare', 'epic', 'legendary'])
const fields = (shape: z.ZodRawShape) => z.looseObject(shape).partial()
const identity = { id: text, name: text, description: text }
const attributes = z.record(text, number)
const condition = z.discriminatedUnion('type', [
  z.object({ type: z.enum(['in_battle', 'in_field', 'target_required', 'target_alive', 'cooldown_ready']) }),
  z.object({ type: z.literal('stat_compare'), stat: z.enum(['hp', 'maxHp', 'mp', 'maxMp', 'sp', 'maxSp', 'level']), operator: z.enum(['>=', '<=', '==', '>']), value: number }),
  z.object({ type: z.literal('flag_required'), flag: text, expected: z.boolean().optional() }),
  z.object({ type: z.literal('resource_enough'), resource, amount: number.nonnegative() }),
])
const effect = z.discriminatedUnion('type', [
  z.object({ type: z.literal('damage'), amount: number.positive(), damageType: z.enum(['physical', 'magical']), includeAttackScaling: z.boolean().optional() }),
  z.object({ type: z.literal('heal'), amount: number.positive(), resource: resource.optional() }),
  z.object({ type: z.literal('resource_delta'), resource, amount: number }),
  z.object({ type: z.literal('set_flag'), flag: text, value: z.boolean() }),
])
const action = z.object({ target: z.enum(['self', 'enemy_single', 'enemy_all', 'none']), conditions: z.array(condition), effects: z.array(effect), cooldownTurns: integer.nonnegative().optional() })
const metadataSchemas: Record<string, z.ZodType> = {
  world: fields({ ...identity, type: z.enum(['campaign', 'sandbox']), available: z.boolean(), version: text, coverImage: text, defaultCharacter: reference, initialPartyCharacterIds: ids, campaignZero: z.object({ originAreaId: text, areaId: text, opening: z.object({ narrative: text, choices: z.array(text).length(3) }) }), createdAt: text, updatedAt: text }),
  areas: fields({ ...identity, type: z.enum(['town', 'adventure']), mapX: number, mapY: number, icon: text, dangerLevel: integer, levelRange: text, backgroundUrl: text.nullable(), scene: reference, shopItemIds: ids, connectedAreas: ids, unlocked: z.boolean(), realmId: reference, regionId: reference, encounterEnemyIds: ids }),
  characters: fields({ ...identity, title: text, codexPluginId: text, portrait: text, live2d: live2dPath, role: z.enum(['guide', 'companion', 'merchant', 'quest-giver', 'enemy', 'npc']), personality: text, backstory: text, location: reference, baseFavorability: number, greeting: text, attributes, quests: ids }),
  outfits: fields({ ...identity, characterId: reference, thumbnail: text, portrait: text, live2d: live2dPath, rarity: z.enum(['common', 'rare', 'epic', 'legendary']) }),
  equipment: fields({ ...identity, type: itemType, rarity, icon: text, level: integer, stats: z.array(z.object({ name: text, value: number })) }),
  items: fields({ ...identity, type: itemType, rarity, icon: text, stackable: z.boolean(), maxStack: integer.positive(), price: integer.nonnegative(), useAction: action }),
  quests: fields({ ...identity, category: z.enum(['main', 'side', 'daily']), level: integer, giver: reference, location: reference, objectives: z.array(fields({ id: text, description: text, type: z.enum(['kill', 'collect', 'talk', 'explore', 'custom']), target: reference, count: integer.positive() })), rewards: z.array(z.object({ type: z.enum(['exp', 'gold', 'item', 'equipment', 'skill']), id: text.optional(), amount: integer.positive() })), prerequisites: ids, nextQuest: reference, completionConditions: z.array(z.object({ type: z.enum(['item_acquired', 'stat_condition', 'adventure_completed', 'enemy_defeated', 'flag_set']), target: text, operator: z.enum(['>=', '<=', '==', '>']).optional(), value: number.optional(), count: integer.positive().optional() })) }),
  enemies: fields({ ...identity, portrait: text, level: integer, health: number, attributes, abilities: ids, drops: z.array(z.object({ itemId: text, chance: number.min(0).max(1) })), experience: integer, gold: integer }),
  grimoire: fields({ ...identity, icon: text, type: z.enum(['active', 'passive', 'ultimate']), element: z.enum(['fire', 'water', 'wind', 'earth', 'light', 'dark', 'neutral']), playerLearnable: z.boolean(), learnLevel: integer, maxLevel: integer, action }),
  realms: fields({ ...identity, icon: text, fogState: z.enum(['hidden', 'partial', 'clear']), accessible: z.boolean(), defaultAreaId: reference, connectedRealms: ids, requirements: ids, mapX: number, mapY: number }),
  regions: fields({ ...identity, realmId: reference, fogState: z.enum(['hidden', 'partial', 'clear']), unlocked: z.boolean(), defaultAreaId: reference, requirements: ids, mapX: number, mapY: number }),
  scenes: fields({ ...identity, splatUrl: text, spawnPosition: vector, spawnRotation: number, spawnPitch: number, floorY: number, cameraHeight: number, groundY: number, ambientLight: number, skybox: text, walls: z.array(z.object({ start: vector, end: vector, height: number })), interactionPoints: z.array(fields({ id: text, name: text, position: vector, radius: number, svgIcon: text, displayType: text, imageUrl: text, imageScale: number, action: z.looseObject({ type: text, target: reference.optional(), panel: text.optional() }) })) }),
}
const campaign = fields({ id: text, title: text, summary: text, worldview: text, presetStory: text, order: number, prerequisiteCampaignIds: ids, presetCharacters: z.array(fields({ id: text, name: text, summary: text, role: text })), tasks: z.array(fields({ id: text, title: text, objective: text, locationAreaId: reference, completionFlagKey: text, prerequisiteTaskIds: ids, gmGuidance: text })) })
const catalog = fields({ ...identity, sceneId: reference, thumbnail: text, type: z.enum(['indoor', 'outdoor', 'fantasy']), isUnlocked: z.boolean() })

// Validate supplied fields without coercion, defaults, stripping, or changing drafts.
export function contentShapeIssues(source: WorldSourceSnapshot): string[] {
  const issues: string[] = []
  const check = (value: unknown, schema: z.ZodType, path: string) => {
    const result = schema.safeParse(value)
    if (!result.success) for (const issue of result.error.issues) issues.push(`${path}${issue.path.length ? '.' + issue.path.map(String).join('.') : ''}: ${issue.message}`)
  }
  for (const locale of ['zh', 'en'] as const) {
    const data = source.locales[locale]
    for (const [dimension, schema] of Object.entries(metadataSchemas)) {
      const value = data.metadata[dimension]
      const path = `locales.${locale}.metadata.${dimension}`
      if (dimension === 'world') check(value, schema, path)
      else if (dimension === 'scenes') {
        if (value && typeof value === 'object' && !Array.isArray(value)) for (const [id, scene] of Object.entries(value)) check(scene, schema, `${path}.${id}`)
      } else if (Array.isArray(value)) value.forEach((entry, index) => check(entry, schema, `${path}[${index}]`))
    }
    data.campaigns.forEach((entry, index) => check(entry, campaign, `locales.${locale}.campaigns[${index}]`))
    data.sceneCatalog.forEach((entry, index) => check(entry, catalog, `locales.${locale}.sceneCatalog[${index}]`))
  }
  return issues
}
