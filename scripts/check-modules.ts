// Checks the rooms, worlds and characters that a pull request adds or changes. HEAD is its merge, whose first parent is the branch it goes to.
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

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

if (import.meta.main) {
  const root = fileURLToPath(new URL('..', import.meta.url))
  for (const [folder, ordinary] of changedModules(root)) {
    if (!ordinary) console.error(`${JSON.stringify(folder)} must hold only ordinary files, no programs and no links`)
    // It says itself what is wrong.
    if (!ordinary || spawnSync(process.execPath, ['apps/engine/scripts/publish-module.ts', folder], { cwd: root, stdio: 'inherit' }).status !== 0) process.exitCode = 1
  }
}
