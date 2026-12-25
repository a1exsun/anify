import { validateAllBilingualDimensions } from '../shared/bilingual-validation.ts'
import type { JsonObject, WorldSourceSnapshot } from './content-contract.ts'

// Runtime-required keys; optional references and optional execution rules stay optional.
const required: Record<string, string[]> = {
  world: ['id', 'name', 'description', 'version', 'type', 'available'],
  areas: ['id', 'name', 'type', 'mapX', 'mapY', 'icon', 'dangerLevel', 'connectedAreas', 'unlocked'],
  characters: ['id', 'name', 'description', 'role', 'baseFavorability', 'attributes'],
  outfits: ['id', 'name', 'description', 'thumbnail', 'rarity'],
  equipment: ['id', 'name', 'type', 'rarity', 'icon', 'level', 'stats', 'description'],
  items: ['id', 'name', 'type', 'rarity', 'icon', 'description', 'stackable', 'maxStack'],
  quests: ['id', 'name', 'description', 'category', 'level', 'objectives', 'rewards'],
  enemies: ['id', 'name', 'description', 'level', 'health', 'attributes', 'abilities', 'drops', 'experience', 'gold'],
  grimoire: ['id', 'name', 'description', 'icon', 'type', 'element', 'playerLearnable'],
  realms: ['id', 'name', 'description', 'icon', 'accessible', 'defaultAreaId', 'connectedRealms', 'requirements', 'mapX', 'mapY'],
  regions: ['id', 'name', 'realmId', 'unlocked', 'requirements', 'defaultAreaId', 'mapX', 'mapY'],
  scenes: ['id', 'name', 'splatUrl', 'spawnPosition', 'floorY', 'walls', 'interactionPoints'],
  campaigns: ['id', 'title', 'summary', 'worldview', 'presetStory', 'presetCharacters', 'tasks'],
  sceneCatalog: ['id', 'name', 'thumbnail', 'sceneId', 'type', 'isUnlocked'],
}
const attributeKeys = ['perception', 'agility', 'strength', 'intelligence', 'charisma']
const isObject = (value: unknown): value is JsonObject => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export function publicationCompletenessIssues(source: WorldSourceSnapshot): string[] {
  const issues = validateAllBilingualDimensions(source).map(issue => issue.message)
  const check = (record: JsonObject, keys: string[], path: string) => {
    for (const key of keys) if (!(key in record)) issues.push(`${path}.${key} is required for publication`)
  }
  for (const locale of ['zh', 'en'] as const) {
    const data = source.locales[locale]
    for (const [dimension, keys] of Object.entries(required)) {
      const value = dimension === 'campaigns' || dimension === 'sceneCatalog' ? data[dimension] : data.metadata[dimension]
      const path = `locales.${locale}.${dimension === 'campaigns' || dimension === 'sceneCatalog' ? '' : 'metadata.'}${dimension}`
      const records = dimension === 'world' ? [value] : dimension === 'scenes' && isObject(value) ? Object.values(value) : Array.isArray(value) ? value : []
      for (const record of records.filter(isObject)) {
        const itemPath = `${path}.${record.id}`
        check(record, keys, itemPath)
        if ((dimension === 'characters' || dimension === 'enemies') && isObject(record.attributes)) check(record.attributes, attributeKeys, `${itemPath}.attributes`)
        if (dimension === 'quests' && Array.isArray(record.objectives)) for (const objective of record.objectives.filter(isObject)) check(objective, ['id', 'description', 'type', 'count'], `${itemPath}.objectives.${objective.id}`)
        if (dimension === 'scenes' && Array.isArray(record.interactionPoints)) for (const point of record.interactionPoints.filter(isObject)) check(point, ['id', 'name', 'position', 'radius', 'action'], `${itemPath}.interactionPoints.${point.id}`)
        if (dimension === 'campaigns') {
          if (Array.isArray(record.tasks)) for (const task of record.tasks.filter(isObject)) check(task, ['id', 'title', 'objective', 'locationAreaId', 'completionFlagKey'], `${itemPath}.tasks.${task.id}`)
          if (Array.isArray(record.presetCharacters)) record.presetCharacters.filter(isObject).forEach((character, index) => check(character, ['name', 'summary'], `${itemPath}.presetCharacters[${index}]`))
        }
      }
    }
  }
  return issues
}
