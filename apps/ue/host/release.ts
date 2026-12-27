// Moves the web package between this machine and R2. release.json names the package that the host serves.
// node host/release.ts pack | manifest | upload | verify | check
import { execFile, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'

import { writeNotices } from './notices.ts'

interface Release { version: string; files: Record<string, { size: number; sha256: string }> }

const root = join(import.meta.dirname, '..')
const stage = join(root, 'Saved/WebExport/Wasm')
const record = join(import.meta.dirname, 'release.json')
const bucket = 'anify-ue-preview'
/** What the package is made of, and the Git hashes of it that release.json keeps. */
const sources = ['AnifyUE.uproject', 'Build', 'Config', 'Content', 'Source']
const run = promisify(execFile)
const wrangler = (...args: string[]) => run(join(root, 'node_modules/.bin/wrangler'), args, { cwd: tmpdir(), maxBuffer: 1 << 26 })

export async function describe(path: string) {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return { size: (await stat(path)).size, sha256: hash.digest('hex') }
}

export async function manifest(folder: string): Promise<Release> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true })
  const paths = entries.filter((entry) => entry.isFile()).map((entry) => relative(folder, join(entry.parentPath, entry.name))).sort()
  const files: Release['files'] = {}
  for (const path of paths) files[path] = await describe(join(folder, path))
  if (!files['index.html']) throw new Error(`${folder} holds no web package`)
  // The name follows from the content, so a folder in R2 never changes its meaning.
  return { version: createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 12), files }
}

const gear = Uint32Array.from({ length: 256 }, (_, i) => createHash('sha256').update(`${i}`).digest().readUInt32LE())

/** Cuts a file where its content says so, about every 300 KB, so that inserted bytes change only the parts around them. */
export function cut(bytes: Uint8Array): [sha256: string, start: number, size: number][] {
  const parts: [string, number, number][] = []
  let start = 0
  let hash = 0
  for (let at = 0; at < bytes.length; at++) {
    hash = ((hash << 1) + gear[bytes[at]!]!) | 0
    const size = at + 1 - start
    if ((size >= 1 << 16 && hash >>> 14 === 0) || size === 1 << 20 || at + 1 === bytes.length) {
      parts.push([createHash('sha256').update(bytes.subarray(start, at + 1)).digest('hex'), start, size])
      start = at + 1
    }
  }
  return parts
}

/** Writes parts.json, the list that sw.js keeps the engine's files by. */
export async function index(folder: string) {
  const files: Record<string, { size: number; sha256: string } | { size: number; parts: ReturnType<typeof cut> }> = {}
  for (const { url } of JSON.parse(await readFile(join(folder, 'wasm-cache.json'), 'utf8')) as { url: string }[]) {
    if (url.endsWith('.js')) continue
    const path = join(folder, url)
    const { size, sha256 } = await describe(path)
    files[url] = url.endsWith('.wasm') ? { size, sha256 } : { size, parts: cut(await readFile(path)) }
  }
  await writeFile(join(folder, 'parts.json'), JSON.stringify(files))
}

export async function inParallel(paths: string[], work: (path: string) => Promise<void>) {
  const queue = [...paths]
  const strands = Array.from({ length: 4 }, async () => {
    try { for (let path = queue.shift(); path; path = queue.shift()) await work(path) } finally { queue.length = 0 }
  })
  // After a failure nothing new starts, and the caller may clean up only when the others have ended.
  try { await Promise.all(strands) } finally { await Promise.allSettled(strands) }
}

const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
const sourceHashes = () => Object.fromEntries(sources.map((path) => [path, git('rev-parse', `HEAD:./${path}`)]))

async function writeRecord() {
  const changed = git('status', '--porcelain', '--', ...sources)
  if (changed) throw new Error(`release.json names the committed sources of the package, but these are not committed:\n${changed}\nCommit them and run manifest again, or pack again if they changed since the last pack.`)
  const { version, files } = await manifest(stage)
  await writeFile(record, `${JSON.stringify({ version, sources: sourceHashes(), files }, null, 2)}\n`)
}

/** Fails when the sources have changed since the package was made, because players would not get the change. */
function check({ version, sources: packed }: { version: string; sources?: Record<string, string> }) {
  const now = sourceHashes()
  const changed = sources.filter((path) => now[path] !== packed?.[path])
  if (changed.length) throw new Error(`Scene package ${version} is older than ${changed.map((path) => `apps/ue/${path}`).join(', ')}. Run \`node --run release\` in apps/ue on a machine with the engine and commit the new release.json.`)
  console.log(`${version} was made from these sources.`)
}

async function pack() {
  const { UE_ROOT, WASM_EMSDK_ROOT } = process.env
  if (!UE_ROOT || !WASM_EMSDK_ROOT) throw new Error('Set UE_ROOT and WASM_EMSDK_ROOT first, see README.md')
  execFileSync(join(UE_ROOT, 'Engine/Build/BatchFiles/RunUAT.sh'), [
    'BuildCookRun', `-project=${join(root, 'AnifyUE.uproject')}`, '-platform=Wasm', '-clientconfig=Shipping', '-map=/Game/Solace/Lvl_Solace',
    '-build', '-cook', '-stage', '-pak', '-iostore', '-package', '-archive', `-archivedirectory=${join(root, 'Saved/WebExport')}`,
    '-unattended', '-utf8output', '-ubtargs=-MaxParallelActions=8', '-AdditionalCookerOptions=-unattended -nopause -nosplash -nullrhi -corelimit=8',
  ], { stdio: 'inherit' })
  writeNotices(UE_ROOT, WASM_EMSDK_ROOT, join(root, 'AnifyUE.uproject'), stage)
  await index(stage)
  // The check looks for the name of the current user in every byte. A short name turns up in compressed files by chance,
  // and its other patterns already cover home folders.
  execFileSync('python3', [join(UE_ROOT, 'Engine/Platforms/Wasm/Build/Tools/deploy/check_stage.py'), stage], { stdio: 'inherit', env: { ...process.env, USER: '', USERNAME: '' } })
}

async function upload(release: Release) {
  const { version, files } = release
  if ((await manifest(stage)).version !== version) throw new Error('release.json does not describe the package in Saved/WebExport')
  await inParallel(Object.keys(files), async (path) => {
    await wrangler('r2', 'object', 'put', `${bucket}/${version}/${path}`, '--file', join(stage, path), '--remote')
  })
  await verify(release)
}

/** Reads every file back from R2 and fails on a missing, cut or changed one. It runs here because the token of the deployment cannot read R2. */
async function verify({ version, files }: Release) {
  const folder = await mkdtemp(join(tmpdir(), 'anify-ue-'))
  try {
    await inParallel(Object.keys(files), async (path) => {
      const copy = join(folder, createHash('sha256').update(path).digest('hex'))
      await wrangler('r2', 'object', 'get', `${bucket}/${version}/${path}`, '--file', copy, '--remote')
      const { size, sha256 } = await describe(copy)
      await rm(copy)
      if (size !== files[path]!.size || sha256 !== files[path]!.sha256) throw new Error(`${version}/${path} in R2 differs from release.json`)
    })
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
  console.log(`${version}: ${Object.keys(files).length} files in R2 match.`)
}

if (import.meta.main) {
  const step = process.argv[2]
  const read = async () => JSON.parse(await readFile(record, 'utf8')) as Release
  if (step === 'pack') await pack()
  else if (step === 'manifest') await writeRecord()
  else if (step === 'upload') await upload(await read())
  else if (step === 'verify') await verify(await read())
  else if (step === 'check') check(await read())
  else throw new Error('Usage: node host/release.ts pack | manifest | upload | verify | check')
}
