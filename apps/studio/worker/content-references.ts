import type { JsonObject, WorldSourceSnapshot } from './content-contract.ts'

function object(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

// Kahn's algorithm avoids recursive stack limits on long authored chains.
function prerequisiteCycleIssue(records: JsonObject[], field: string, path: string): string | null {
  const ids = new Set(records.map(record => String(record.id)))
  const remaining = new Map<string, number>()
  const dependants = new Map<string, string[]>()
  for (const record of records) {
    const id = String(record.id)
    const values = record[field]
    const dependencies = new Set(Array.isArray(values) ? values.filter((value): value is string => typeof value === 'string' && ids.has(value)) : [])
    remaining.set(id, dependencies.size)
    for (const dependency of dependencies) {
      const list = dependants.get(dependency) ?? []
      list.push(id)
      dependants.set(dependency, list)
    }
  }
  const ready = [...remaining].filter(([, count]) => count === 0).map(([id]) => id)
  for (let index = 0; index < ready.length; index++) {
    for (const id of dependants.get(ready[index]) ?? []) {
      const count = remaining.get(id)! - 1
      remaining.set(id, count)
      if (count === 0) ready.push(id)
    }
  }
  const blocked = [...remaining].filter(([, count]) => count > 0).map(([id]) => id)
  return blocked.length ? `${path} contains a prerequisite cycle; blocked IDs: ${blocked.join(', ')}` : null
}

// Reference syntax belongs to drafts; target resolution belongs to publication.
export function contentReferenceIssues(source: WorldSourceSnapshot, publication: boolean): string[] {
  const issues: string[] = []
  for (const locale of ['zh', 'en'] as const) {
    const data = source.locales[locale]
    const metadata = data.metadata
    const prefix = `locales.${locale}`
    const entries = (key: string): JsonObject[] => {
      const value = metadata[key]
      return Array.isArray(value) ? value.filter(object) : []
    }
    const ids = (key: string) => new Set(entries(key).map((entry) => String(entry.id)))
    const areas = ids('areas'), realms = ids('realms'), regions = ids('regions')
    const characters = ids('characters'), enemies = ids('enemies'), abilities = ids('grimoire')
    const items = ids('items'), equipment = ids('equipment'), quests = ids('quests')
    const catalog = new Set([...items, ...equipment])
    const scenes = new Set(Object.keys(object(metadata.scenes) ? metadata.scenes : {}))
    const campaigns = data.campaigns.filter(object)
    const campaignIds = new Set(campaigns.map((entry) => String(entry.id)))
    const ref = (value: unknown, targets: Set<string>, path: string) => {
      if (value === undefined || value === null || value === '') return
      if (typeof value !== 'string' || !value.trim() || value !== value.trim()) {
        issues.push(`${path} must be a reference ID string`)
      } else if (publication && !targets.has(value)) {
        issues.push(`${path} references unknown ID ${value}`)
      }
    }
    const requiredRef = (value: unknown, targets: Set<string>, path: string) => {
      if (publication && (value === undefined || value === null || value === '')) issues.push(`${path} requires a reference ID`)
      else ref(value, targets, path)
    }
    const refs = (value: unknown, targets: Set<string>, path: string) => {
      if (value === undefined) return
      if (!Array.isArray(value)) { issues.push(`${path} must be an array of reference IDs`); return }
      if (new Set(value).size !== value.length) issues.push(`${path} contains duplicate reference IDs`)
      value.forEach((id, index) => {
        if (typeof id !== 'string' || !id.trim()) issues.push(`${path}[${index}] must be a non-empty reference ID`)
        else ref(id, targets, `${path}[${index}]`)
      })
    }
    const rows = (value: unknown, path: string): JsonObject[] => {
      if (value === undefined) return []
      if (!Array.isArray(value) || value.some((row) => !object(row))) {
        issues.push(`${path} must be an array of objects`)
        return []
      }
      return value.filter(object)
    }
    const positive = (value: unknown, path: string) => {
      if (value !== undefined && (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)) {
        issues.push(`${path} must be a positive safe integer`)
      }
    }
    for (const item of entries('items')) {
      if (item.price !== undefined && (typeof item.price !== 'number' || !Number.isSafeInteger(item.price) || item.price < 0)) {
        issues.push(`${prefix}.metadata.items.${item.id}.price must be a non-negative safe integer`)
      }
    }
    if (object(metadata.world)) {
      ref(metadata.world.defaultCharacter, characters, `${prefix}.metadata.world.defaultCharacter`)
      refs(metadata.world.initialPartyCharacterIds, characters, `${prefix}.metadata.world.initialPartyCharacterIds`)
      if (object(metadata.world.campaignZero)) {
        requiredRef(metadata.world.campaignZero.originAreaId, areas, `${prefix}.metadata.world.campaignZero.originAreaId`)
        requiredRef(metadata.world.campaignZero.areaId, areas, `${prefix}.metadata.world.campaignZero.areaId`)
      }
    }
    for (const area of entries('areas')) {
      const path = `${prefix}.metadata.areas.${area.id}`
      refs(area.connectedAreas, areas, `${path}.connectedAreas`)
      refs(area.shopItemIds, items, `${path}.shopItemIds`)
      refs(area.encounterEnemyIds, enemies, `${path}.encounterEnemyIds`)
      ref(area.realmId, realms, `${path}.realmId`)
      ref(area.regionId, regions, `${path}.regionId`)
      ref(area.scene, scenes, `${path}.scene`)
    }
    for (const realm of entries('realms')) {
      const path = `${prefix}.metadata.realms.${realm.id}`
      refs(realm.connectedRealms, realms, `${path}.connectedRealms`)
      ref(realm.defaultAreaId, areas, `${path}.defaultAreaId`)
    }
    for (const region of entries('regions')) {
      const path = `${prefix}.metadata.regions.${region.id}`
      requiredRef(region.realmId, realms, `${path}.realmId`)
      ref(region.defaultAreaId, areas, `${path}.defaultAreaId`)
    }
    for (const character of entries('characters')) {
      const path = `${prefix}.metadata.characters.${character.id}`
      ref(character.location, areas, `${path}.location`)
      refs(character.quests, quests, `${path}.quests`)
    }
    for (const outfit of entries('outfits')) ref(outfit.characterId, characters, `${prefix}.metadata.outfits.${outfit.id}.characterId`)
    for (const enemy of entries('enemies')) {
      const path = `${prefix}.metadata.enemies.${enemy.id}`
      refs(enemy.abilities, abilities, `${path}.abilities`)
      for (const [index, drop] of rows(enemy.drops, `${path}.drops`).entries()) {
        requiredRef(drop.itemId, catalog, `${path}.drops[${index}].itemId`)
        if (typeof drop.chance !== 'number' || !Number.isFinite(drop.chance) || drop.chance < 0 || drop.chance > 1) {
          issues.push(`${path}.drops[${index}].chance must be between 0 and 1`)
        }
      }
    }
    if (object(metadata.starterKit)) {
      for (const [index, grant] of rows(metadata.starterKit.grants, `${prefix}.metadata.starterKit.grants`).entries()) {
        requiredRef(grant.itemId, catalog, `${prefix}.metadata.starterKit.grants[${index}].itemId`)
      }
    }
    for (const quest of entries('quests')) {
      const path = `${prefix}.metadata.quests.${quest.id}`
      ref(quest.giver, characters, `${path}.giver`)
      ref(quest.location, areas, `${path}.location`)
      ref(quest.nextQuest, quests, `${path}.nextQuest`)
      refs(quest.prerequisites, quests, `${path}.prerequisites`)
      for (const [index, objective] of rows(quest.objectives, `${path}.objectives`).entries()) {
        const targets = objective.type === 'kill' ? enemies : objective.type === 'collect' ? catalog
          : objective.type === 'talk' ? characters : objective.type === 'explore' ? areas : null
        if (targets) requiredRef(objective.target, targets, `${path}.objectives[${index}].target`)
        positive(objective.count, `${path}.objectives[${index}].count`)
      }
      for (const [index, reward] of rows(quest.rewards, `${path}.rewards`).entries()) {
        const targets = reward.type === 'item' ? items : reward.type === 'equipment' ? equipment : reward.type === 'skill' ? abilities : null
        if (targets) requiredRef(reward.id, targets, `${path}.rewards[${index}].id`)
        positive(reward.amount, `${path}.rewards[${index}].amount`)
      }
      for (const [index, condition] of rows(quest.completionConditions, `${path}.completionConditions`).entries()) {
        const targets = condition.type === 'item_acquired' ? catalog : condition.type === 'enemy_defeated' ? enemies : condition.type === 'adventure_completed' ? areas : null
        if (targets) requiredRef(condition.target, targets, `${path}.completionConditions[${index}].target`)
        positive(condition.count, `${path}.completionConditions[${index}].count`)
      }
    }
    for (const campaign of campaigns) {
      const path = `${prefix}.campaigns.${campaign.id}`
      refs(campaign.prerequisiteCampaignIds, campaignIds, `${path}.prerequisiteCampaignIds`)
      const tasks = rows(campaign.tasks, `${path}.tasks`)
      const taskIds = new Set(tasks.map((task) => String(task.id)))
      for (const task of tasks) {
        requiredRef(task.locationAreaId, areas, `${path}.tasks.${task.id}.locationAreaId`)
        refs(task.prerequisiteTaskIds, taskIds, `${path}.tasks.${task.id}.prerequisiteTaskIds`)
      }
    }
    if (publication) {
      const graphs: Array<[JsonObject[], string, string]> = [
        [entries('quests'), 'prerequisites', `${prefix}.metadata.quests`],
        [campaigns, 'prerequisiteCampaignIds', `${prefix}.campaigns`],
        ...campaigns.map(c => [rows(c.tasks, `${prefix}.campaigns.${c.id}.tasks`), 'prerequisiteTaskIds', `${prefix}.campaigns.${c.id}.tasks`] as [JsonObject[], string, string]),
      ]
      for (const [records, field, path] of graphs) {
        const issue = prerequisiteCycleIssue(records, field, path)
        if (issue) issues.push(issue)
      }
    }
    for (const entry of data.sceneCatalog.filter(object)) ref(entry.sceneId, scenes, `${prefix}.sceneCatalog.${entry.id}.sceneId`)
    if (object(metadata.scenes)) {
      for (const [id, scene] of Object.entries(metadata.scenes)) {
        if (!object(scene)) continue
        for (const point of rows(scene.interactionPoints, `${prefix}.metadata.scenes.${id}.interactionPoints`)) {
          if (object(point.action) && point.action.type === 'scene-switch') {
            ref(point.action.target, scenes, `${prefix}.metadata.scenes.${id}.interactionPoints.${point.id}.action.target`)
          }
        }
      }
    }
  }
  return issues
}
