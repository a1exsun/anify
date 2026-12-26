import { createEmptyWorldSource, type JsonObject, type WorldSourceSnapshot } from '../../worker/content-contract.ts'

type Texts = { name: string; description: string; town: string; wilds: string }

// The smallest world a new save can enter: one town, one adventure and one entry of every other kind,
// so that a publication that loses a kind is visible.
// Area IDs repeat across worlds on purpose, so any cross-world mix-up is visible.
export function playableWorldSource(worldId: string, texts: Record<'zh' | 'en', Texts>): WorldSourceSnapshot {
  const source = createEmptyWorldSource(worldId, texts.zh.name)
  for (const locale of ['zh', 'en'] as const) {
    const { name, description, town, wilds } = texts[locale]
    const { metadata, campaigns, documents } = source.locales[locale]
    Object.assign(metadata.world as JsonObject, { name, description, available: true })
    const area = { icon: '', dangerLevel: 0, unlocked: true, mapX: 0, mapY: 0 }
    metadata.areas = [
      { ...area, id: 'town', name: town, type: 'town', connectedAreas: ['wilds'] },
      { ...area, id: 'wilds', name: wilds, type: 'adventure', dangerLevel: 1, mapX: 1, connectedAreas: ['town'] },
    ]
    const entry = (id: string) => ({ id, name: `${name} ${id}`, description, icon: '' })
    const attributes = { perception: 1, agility: 1, strength: 1, intelligence: 1, charisma: 1 }
    const place = { defaultAreaId: null, requirements: [], mapX: 0, mapY: 0 }
    metadata.characters = [{ ...entry('guide'), role: 'npc', baseFavorability: 0, attributes }]
    metadata.outfits = [{ ...entry('cloak'), thumbnail: '', rarity: 'common' }]
    metadata.starterKit = { enabled: true, grants: [{ itemId: 'potion', quantity: 1 }] }
    metadata.equipment = [{ ...entry('sword'), type: 'weapon', rarity: 'common', level: 1, stats: [] }]
    metadata.items = [{ ...entry('potion'), type: 'consumable', rarity: 'common', stackable: true, maxStack: 9 }]
    metadata.quests = [{ ...entry('errand'), category: 'side', level: 1, objectives: [], rewards: [] }]
    metadata.enemies = [{ ...entry('crab'), level: 1, health: 1, attributes, abilities: [], drops: [], experience: 0, gold: 0 }]
    metadata.grimoire = [{ ...entry('spark'), type: 'active', element: 'fire', playerLearnable: false }]
    metadata.realms = [{ ...entry('coast'), ...place, accessible: true, connectedRealms: [] }]
    metadata.regions = [{ ...entry('shore'), ...place, realmId: 'coast', unlocked: true }]
    campaigns.push({ id: 'story', title: name, summary: description, worldview: description, presetStory: description, presetCharacters: [], tasks: [] })
    documents.notes = { text: description }
  }
  return source
}

export const TIDE_HARBOR = {
  zh: { name: '潮汐港', description: '灯塔熄灭后的海港。', town: '旧码头', wilds: '沉船湾' },
  en: { name: 'Tide Harbor', description: 'A harbor after its lighthouse went dark.', town: 'Old Pier', wilds: 'Wreck Bay' },
}
export const STAR_PEAK = {
  zh: { name: '星陨峰', description: '坠星照亮的雪山。', town: '山脚驿站', wilds: '陨星裂谷' },
  en: { name: 'Star Peak', description: 'A snowy mountain lit by a fallen star.', town: 'Foothill Inn', wilds: 'Starfall Rift' },
}
