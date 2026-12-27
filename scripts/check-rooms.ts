// Checks the rooms that a pull request adds or changes. HEAD is its merge, whose first parent is the branch it goes to.
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const FILES = ['preview.jpg', 'room.glb', 'room.json']

/** The folders in rooms/ that HEAD changed and still has, each with whether it holds exactly the three files of a room. */
export function changedRooms(root: string): Map<string, boolean> {
  // Names from strangers may hold spaces and line breaks, so each one ends with a zero byte.
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean)
  const folderOf = (path: string) => /^rooms\/[^/]+(?=\/)/.exec(path)?.[0]
  // Not with --format, which puts a name with a line break in quotes.
  const files = git('ls-tree', '-r', '-z', 'HEAD', 'rooms/').map((entry) => ({ mode: entry.slice(0, 6), path: entry.slice(entry.indexOf('\t') + 1) }))
  const changed = new Set(git('diff', '--name-only', '--no-renames', '-z', 'HEAD^1', 'HEAD', '--', 'rooms/').map(folderOf))
  return new Map([...changed].flatMap((folder) => {
    const held = files.filter(({ path }) => folder && folderOf(path) === folder)
    // Any other mode is a program or a link to something else.
    return folder && held.length ? [[folder, held.length === FILES.length && held.every(({ mode, path }, at) => mode === '100644' && path === `${folder}/${FILES[at]}`)] as const] : []
  }))
}

if (import.meta.main) {
  const root = fileURLToPath(new URL('..', import.meta.url))
  for (const [folder, complete] of changedRooms(root)) {
    if (!complete) console.error(`${JSON.stringify(folder)} must hold exactly ${FILES.join(', ')}`)
    // It says itself what is wrong.
    if (!complete || spawnSync(process.execPath, ['apps/engine/scripts/publish-room.ts', folder], { cwd: root, stdio: 'inherit' }).status !== 0) process.exitCode = 1
  }
}
