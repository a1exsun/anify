import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseAdventure } from '../packages/core/src/index.ts'

export function checkSamples(folder = fileURLToPath(new URL('../samples/', import.meta.url))) {
  const owners = new Map<string, string>()
  return globSync('*/adventure.json', { cwd: folder }).sort().map((file) => {
    try {
      const { id, revision, title, scenes } = parseAdventure(JSON.parse(readFileSync(join(folder, file), 'utf8')))
      const other = owners.get(id)
      if (other) throw new Error(`duplicate adventure id ${id} in ${other} and ${file}`)
      owners.set(id, file)
      return { id, revision, title, scenes: scenes.length }
    } catch (error) {
      throw new Error(`${file}: ${String(error)}`, { cause: error })
    }
  })
}

if (import.meta.main) console.table(checkSamples())
