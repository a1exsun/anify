import { checkWorld, createEmptyWorldSource, type JsonObject, type WorldSource } from '../src/check.ts'

export type LocaleSource = WorldSource['locales']['zh']
/** What is wrong with a draft, or with a publication, as one text. Empty when nothing is. */
export const draft = (source: unknown) => checkWorld(source, { publication: false }).join('\n')
export const publish = (source: unknown) => checkWorld(source, { publication: true }).join('\n')

/** A new world with the same change in both languages. */
export function worldSource(change: (data: LocaleSource) => void = () => {}): WorldSource {
  const source = { ...createEmptyWorldSource('test', 'Test'), author: 'Test' }
  for (const locale of ['zh', 'en'] as const) change(source.locales[locale])
  return source
}

// Complete reference-test fixtures so failures exercise references, not missing fields.
export function completeReferenceFixture(source: WorldSource): WorldSource {
  const attributes = { perception: 10, agility: 10, strength: 10, intelligence: 10, charisma: 10 }
  const defaults: Record<string, JsonObject> = {
    areas: { name: 'Town', type: 'town', mapX: 0, mapY: 0, icon: '', dangerLevel: 1, connectedAreas: [], unlocked: true },
    characters: { name: 'Actor', description: 'Actor', role: 'npc', baseFavorability: 0, attributes },
    outfits: { name: 'Outfit', description: 'Outfit', thumbnail: '', rarity: 'common' },
    items: { name: 'Item', description: 'Item', type: 'consumable', rarity: 'common', icon: '', stackable: false, maxStack: 100 },
    equipment: { name: 'Equipment', description: 'Equipment', type: 'weapon', rarity: 'common', icon: '', level: 1, stats: [] },
    enemies: { name: 'Enemy', description: 'Enemy', level: 1, health: 10, attributes, abilities: [], drops: [], experience: 0, gold: 0 },
    grimoire: { name: 'Ability', description: 'Ability', icon: '', type: 'active', element: 'neutral', playerLearnable: false },
    quests: { name: 'Quest', description: 'Quest', category: 'side', level: 1, objectives: [], rewards: [] },
    realms: { name: 'Realm', description: 'Realm', icon: '', accessible: true, defaultAreaId: null, connectedRealms: [], requirements: [], mapX: 0, mapY: 0 },
    regions: { name: 'Region', unlocked: true, defaultAreaId: null, requirements: [], mapX: 0, mapY: 0 },
  }
  for (const locale of ['zh', 'en'] as const) {
    const data = source.locales[locale]
    // Engine prefers the realm named after the world, so this entry never depends on the records under test.
    const realms = data.metadata.realms as JsonObject[]
    if (!realms.some(realm => realm.id === source.worldId)) {
      data.metadata.realms = [...realms, { id: source.worldId, defaultAreaId: 'fixture-town' }]
    }
    if (!(data.metadata.areas as JsonObject[]).some(area => area.id === 'fixture-town')) {
      data.metadata.areas = [...data.metadata.areas as JsonObject[],
        { id: 'fixture-town', connectedAreas: ['fixture-wilds'] },
        { id: 'fixture-wilds', type: 'adventure', connectedAreas: ['fixture-town'] }]
    }
    ;(data.metadata.world as JsonObject).description = 'Fixture world'
    for (const [key, fields] of Object.entries(defaults)) {
      data.metadata[key] = (data.metadata[key] as JsonObject[]).map(record => ({ ...structuredClone(fields), ...record }))
    }
    data.campaigns = (data.campaigns as JsonObject[]).map(campaign => ({
      title: 'Campaign', summary: 'Summary', worldview: 'World', presetStory: 'Story', presetCharacters: [], ...campaign,
      tasks: ((campaign.tasks ?? []) as JsonObject[]).map(task => ({ title: 'Task', objective: 'Task objective', completionFlagKey: `done-${task.id}`, ...task })),
    }))
  }
  return source
}
