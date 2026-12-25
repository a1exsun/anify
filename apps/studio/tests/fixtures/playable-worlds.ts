import { createEmptyWorldSource, type JsonObject, type WorldSourceSnapshot } from '../../worker/content-contract.ts'

type Texts = { name: string; description: string; town: string; wilds: string }

// The smallest world a new save can enter: one town and one adventure, with no 3D scenes.
// Area IDs repeat across worlds on purpose, so any cross-world mix-up is visible.
export function playableWorldSource(worldId: string, texts: Record<'zh' | 'en', Texts>): WorldSourceSnapshot {
  const source = createEmptyWorldSource(worldId, texts.zh.name)
  for (const locale of ['zh', 'en'] as const) {
    const { name, description, town, wilds } = texts[locale]
    const metadata = source.locales[locale].metadata
    Object.assign(metadata.world as JsonObject, { name, description, available: true })
    const area = { icon: '', dangerLevel: 0, unlocked: true, mapX: 0, mapY: 0 }
    metadata.areas = [
      { ...area, id: 'town', name: town, type: 'town', connectedAreas: ['wilds'] },
      { ...area, id: 'wilds', name: wilds, type: 'adventure', dangerLevel: 1, mapX: 1, connectedAreas: ['town'] },
    ]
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
