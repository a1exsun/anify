// Checks the rooms, worlds and characters that a pull request adds or changes. HEAD is its merge, whose first parent is the branch it goes to. No two rooms may have the same apartment.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJson } from '../packages/module-contract/src/json.ts'
import type { Room } from '../packages/module-contract/src/room.ts'

const KINDS = ['rooms/', 'worlds/', 'characters/']

/** The folders in rooms/, worlds/ and characters/ that HEAD changed and still has, each with whether it holds nothing but ordinary files. */
export function changedModules(root: string): Map<string, boolean> {
  // Names from strangers may hold spaces and line breaks, so each one ends with a zero byte.
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean)
  const folderOf = (path: string) => /^(?:rooms|worlds|characters)\/[^/]+(?=\/)/.exec(path)?.[0]
  // Not with --format, which puts a name with a line break in quotes.
  const files = git('ls-tree', '-r', '-z', 'HEAD', ...KINDS).map((entry) => ({ mode: entry.slice(0, 6), path: entry.slice(entry.indexOf('\t') + 1) }))
  const changed = new Set(git('diff', '--name-only', '--no-renames', '-z', 'HEAD^1', 'HEAD', '--', ...KINDS).map(folderOf))
  return new Map([...changed].flatMap((folder) => {
    const held = files.filter(({ path }) => folder && folderOf(path) === folder)
    // Any other mode is a program or a link to something else.
    return folder && held.length ? [[folder, held.every(({ mode }) => mode === '100644')] as const] : []
  }))
}

/** The apartments that more than one folder in rooms/ has, also one that this pull request leaves alone. */
export function sharedApartments(root: string): string[] {
  const rooms = join(root, 'rooms')
  const found = new Map<string, string[]>()
  for (const id of readdirSync(rooms)) {
    const file = join(rooms, id, 'room.json')
    // What else is wrong with it, the check of its folder says.
    const place = existsSync(file) ? (readJson(readFileSync(file)) as Partial<Room> | undefined)?.place : undefined
    if (place?.type !== 'apartment') continue
    const door = `${place.building} ${place.unit}`
    found.set(door, [...(found.get(door) ?? []), id])
  }
  return [...found].filter(([, ids]) => ids.length > 1).map(([door, ids]) => `The apartment ${JSON.stringify(door)} belongs to more than one room: ${ids.map((id) => JSON.stringify(id)).join(', ')}`)
}

if (import.meta.main) {
  const root = fileURLToPath(new URL('..', import.meta.url))
  for (const [folder, ordinary] of changedModules(root)) {
    if (!ordinary) console.error(`${JSON.stringify(folder)} must hold only ordinary files, no programs and no links`)
    // It says itself what is wrong.
    if (!ordinary || spawnSync(process.execPath, ['apps/engine/scripts/publish-module.ts', folder], { cwd: root, stdio: 'inherit' }).status !== 0) process.exitCode = 1
  }
  for (const issue of sharedApartments(root)) {
    console.error(issue)
    process.exitCode = 1
  }
}
