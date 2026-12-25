export type Grant = { item: string; count: number }
export type Item = { id: string; name: string; description: string; slot?: string; bonus?: number }
export type Effects = { quest?: 'accept' | 'complete'; gain?: Grant[]; spend?: Grant[] }
/** With a check, `to` and the effects apply on success only. */
export type Choice = Effects & { id: string; label: string; to: string; check?: { difficulty: number; failure: string } }
/** A scene without choices is an ending. */
export type Scene = { id: string; title: string; text: string; choices: Choice[] }
export type Adventure = {
  format: 1
  id: string
  /** Raise this when a change would make existing saves wrong. */
  revision: number
  title: string
  items: Item[]
  quest: { title: string; goal: string; reward: Grant[] }
  start: string
  scenes: Scene[]
}

const idPattern = /^[a-z][a-z0-9-]{0,47}$/

/** Checks untrusted sample data and lists every problem with its place. */
export function parseAdventure(value: unknown): Adventure {
  const problems: string[] = []
  const report = (path: string, message: string) => { problems.push(`${path}: ${message}`) }
  const stopOnProblems = () => { if (problems.length > 0) throw new Error(`Invalid adventure\n${problems.join('\n')}`) }

  function fields(input: unknown, path: string, names: string[]): Record<string, unknown> {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      report(path, 'must be an object')
      return {}
    }
    for (const name of Object.keys(input)) if (!names.includes(name)) report(`${path}.${name}`, 'is not a known field')
    return input as Record<string, unknown>
  }
  function text(input: unknown, path: string): string {
    if (typeof input === 'string' && input.trim() !== '' && input.length <= 2000) return input
    report(path, 'must be text of 1 to 2000 characters')
    return ''
  }
  function id(input: unknown, path: string): string {
    if (typeof input === 'string' && idPattern.test(input)) return input
    report(path, 'must be a lowercase id')
    return ''
  }
  function integer(input: unknown, path: string, min: number, max: number): number {
    if (Number.isInteger(input) && (input as number) >= min && (input as number) <= max) return input as number
    report(path, `must be a whole number from ${min} to ${max}`)
    return min
  }
  function list<T>(input: unknown, path: string, read: (entry: unknown, path: string) => T): T[] {
    if (Array.isArray(input)) return input.map((entry, index) => read(entry, `${path}[${index}]`))
    report(path, 'must be a list')
    return []
  }
  function unique(values: string[], path: string) {
    for (const [index, entry] of values.entries()) if (values.indexOf(entry) !== index) report(path, `repeats "${entry}"`)
  }
  function grants(input: unknown, path: string): Grant[] {
    const result = list(input, path, (entry, at) => {
      const { item, count } = fields(entry, at, ['item', 'count'])
      return { item: id(item, `${at}.item`), count: integer(count, `${at}.count`, 1, 100) }
    })
    if (result.length === 0) report(path, 'must not be empty')
    unique(result.map(({ item }) => item), path)
    return result
  }
  function item(input: unknown, path: string): Item {
    const raw = fields(input, path, ['id', 'name', 'description', 'slot', 'bonus'])
    const result: Item = { id: id(raw.id, `${path}.id`), name: text(raw.name, `${path}.name`), description: text(raw.description, `${path}.description`) }
    if ('slot' in raw || 'bonus' in raw) {
      result.slot = id(raw.slot, `${path}.slot`)
      result.bonus = integer(raw.bonus, `${path}.bonus`, 0, 10)
    }
    return result
  }
  function choice(input: unknown, path: string): Choice {
    const raw = fields(input, path, ['id', 'label', 'to', 'check', 'quest', 'gain', 'spend'])
    const result: Choice = { id: id(raw.id, `${path}.id`), label: text(raw.label, `${path}.label`), to: id(raw.to, `${path}.to`) }
    if ('check' in raw) {
      const check = fields(raw.check, `${path}.check`, ['difficulty', 'failure'])
      result.check = { difficulty: integer(check.difficulty, `${path}.check.difficulty`, 1, 40), failure: id(check.failure, `${path}.check.failure`) }
    }
    if ('quest' in raw) {
      if (raw.quest === 'accept' || raw.quest === 'complete') result.quest = raw.quest
      else report(`${path}.quest`, 'must be "accept" or "complete"')
    }
    if ('gain' in raw) result.gain = grants(raw.gain, `${path}.gain`)
    if ('spend' in raw) result.spend = grants(raw.spend, `${path}.spend`)
    return result
  }

  const raw = fields(value, 'adventure', ['format', 'id', 'revision', 'title', 'items', 'quest', 'start', 'scenes'])
  if (raw.format !== 1) report('format', 'must be 1')
  const quest = fields(raw.quest, 'quest', ['title', 'goal', 'reward'])
  const adventure: Adventure = {
    format: 1,
    id: id(raw.id, 'id'),
    revision: integer(raw.revision, 'revision', 1, 1_000_000),
    title: text(raw.title, 'title'),
    items: list(raw.items, 'items', item),
    quest: { title: text(quest.title, 'quest.title'), goal: text(quest.goal, 'quest.goal'), reward: grants(quest.reward, 'quest.reward') },
    start: id(raw.start, 'start'),
    scenes: list(raw.scenes, 'scenes', (entry, path) => {
      const scene = fields(entry, path, ['id', 'title', 'text', 'choices'])
      const choices = list(scene.choices, `${path}.choices`, choice)
      unique(choices.map((option) => option.id), `${path}.choices`)
      return { id: id(scene.id, `${path}.id`), title: text(scene.title, `${path}.title`), text: text(scene.text, `${path}.text`), choices }
    }),
  }
  stopOnProblems()

  const items = new Set(adventure.items.map((entry) => entry.id))
  const scenes = new Map(adventure.scenes.map((scene) => [scene.id, scene]))
  const targets = (option: Choice) => option.check ? [option.to, option.check.failure] : [option.to]
  const checkItems = (list: Grant[], path: string) => {
    for (const grant of list) if (!items.has(grant.item)) report(path, `names the unknown item "${grant.item}"`)
  }
  unique(adventure.items.map((entry) => entry.id), 'items')
  unique(adventure.scenes.map((scene) => scene.id), 'scenes')
  checkItems(adventure.quest.reward, 'quest.reward')
  if (!scenes.has(adventure.start)) report('start', `names the unknown scene "${adventure.start}"`)
  for (const scene of adventure.scenes) {
    for (const option of scene.choices) {
      const path = `scenes.${scene.id}.${option.id}`
      checkItems([...option.gain ?? [], ...option.spend ?? []], path)
      for (const target of targets(option)) if (!scenes.has(target)) report(path, `leads to the unknown scene "${target}"`)
    }
  }
  const options = adventure.scenes.flatMap((scene) => scene.choices)
  for (const step of ['accept', 'complete'] as const) if (!options.some((option) => option.quest === step)) report('quest', `has no choice that can ${step} it`)
  stopOnProblems()

  const reached = new Set([adventure.start])
  for (const id of reached) for (const option of scenes.get(id)!.choices) for (const target of targets(option)) reached.add(target)
  const finishing = new Set(adventure.scenes.filter((scene) => scene.choices.length === 0).map((scene) => scene.id))
  for (let size = -1; size !== finishing.size;) {
    size = finishing.size
    for (const scene of adventure.scenes) if (scene.choices.some((option) => targets(option).some((target) => finishing.has(target)))) finishing.add(scene.id)
  }
  for (const { id } of adventure.scenes) {
    if (!reached.has(id)) report(`scenes.${id}`, 'cannot be reached')
    if (!finishing.has(id)) report(`scenes.${id}`, 'never leads to an ending')
  }
  stopOnProblems()
  return adventure
}
