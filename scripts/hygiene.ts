// Public hygiene: no tracked file may carry a secret, a private file name, a path of someone's machine,
// a private or real address, a large file or a file type that has no place here, and no code a name of the official world.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const privateName = /(^|\/)(\.env[^/]*|\.dev\.vars[^/]*|\.npmrc|id_(rsa|ed25519)[^/]*|[^/]*\.(pem|key|p8|p12|pfx|keystore))$/i
const content: [string, RegExp][] = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY/],
  ['access key', /\b(AIza[\w-]{30,}|sk-[\w-]{20,}|gh[pousr]_\w{30,}|github_pat_\w{30,}|npm_\w{30,}|AKIA[A-Z0-9]{16}|xox[abprs]-[\w-]{10,}|([sr]k_live|whsec|hf|cf(k|ut|at))_\w{16,}|(glpat|GOCSPX)-[\w-]{16,}|hooks\.slack\.com\/services\/T)/],
  // Keys without a known prefix, by the name in front of them: a long value with letters and digits that is neither a test value nor a call.
  ['secret value', /(token|secret|password|api_?key|signing_?key)["']?\s*[:=]\s*["'`]?(?![\w-]*test)(?![\w+/.-]*\()(?=[\w+/-]*\d)(?=[\w+/-]*[a-z])[\w+/-]{24,}|\bBearer (?=\S*\d)[\w.-]{24,}/i],
  // The deployment writes these into wrangler.jsonc, and so does a developer.
  ['resource id', /"(database_)?id":\s*"(?!0{8})([0-9a-f]{32}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})"/],
  ['signed token', /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\./],
  // Only Studio holds the real text. Also inside a string, as in a backup.
  ['text of host.adult', /"id\\*":\s*\\*"host\.adult\\*"[^}]*?"content\\*":\s*\\*"(?!Placeholder\. The published text is maintained in Studio\.\\*")/],
  ['local path', /((?<![\w.-])\/(Users|home)\/|[A-Z]:[\\/]{1,2}Users[\\/]{1,2}|\/Volumes\/)\w/],
  ['private address', /(?<![\d.])(10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.\d+\.\d+(?![\d.])|\.ts\.net\b/],
]
const fileType = /(^|\/)(LICENSE[^/]*|Dockerfile|commit-msg|pre-push|\.(docker|git|prettier)ignore|\.gitattributes|\.lfsconfig|\.node-version|\.prettierrc)$|\.(ts|tsx|js|css|html|svg|py|sh|sql|json|jsonc|rules|yml|yaml|md|txt|png|jpg|webp|glb|mp4|sb|h|cpp|cs|ini|uproject|uasset|umap|blend|npy|mid|mei)$/
const maxBytes = 2_000_000
const roomModel = /^rooms\/[^/]+\/room\.glb$/
// MAX_MODEL_BYTES of packages/module-contract, whose packages may not be installed where this runs.
const maxModelBytes = 3 * 1024 * 1024
// The look-behind starts one search per word, or a large file without spaces would take minutes.
const email = /(?<![\w.+-])[\w.+-]+@(?:[\w-]+\.)+[a-z]{2,}\b/gi
// Also the address of a Git remote and the name of a picture for sharp screens.
const placeholder = /^git@github\.com$|@\dx\.(png|jpg|webp)$|@((.+\.)?example\.(com|net|org)|.+\.(example|test|invalid|local|localhost)|users\.noreply\.github\.com)$/i
/** Compressed bytes look like short addresses by chance, so a binary file must show a longer one. */
const emailInBinary = /(?<![\w.+-])[\w.+-]{4,}@[\w-]{4,}(?:\.[\w-]+)*\.(?:com|net|org|edu|io|ai|dev|app|work|cn|au)\b/gi

/** Harmless text that looks like a leak, allowed only in the files that need it. */
const containerHome = /\/home\/codex\b/g
const googleSigner = /securetoken@system\.gserviceaccount\.com/g
const allowed: Record<string, RegExp> = {
  'apps/codex-shell/Dockerfile': containerHome,
  'apps/codex-shell/scripts/bootstrap-codex-plugin.ts': containerHome,
  'apps/codex-shell/src/server/config.ts': containerHome,
  'apps/codex-shell/src/worker/env.ts': containerHome,
  'apps/codex-shell/tests/env.test.ts': /\/home\/codex\b|password@host\.docker\.internal/g,
  'apps/codex-shell/tests/worker-runtime/workerRuntime.test.ts': /Bearer header\.\w+\.signature/g,
  'apps/engine/tests/helpers/game-points-fixture.ts': googleSigner,
  'apps/engine/tests/helpers/local-engine.ts': googleSigner,
  'apps/engine/tests/mcp/engine-mcp.spec.ts': /sk-super[-]secret-provider-key/g,
  // Part of a copyright line that has to stay as it is.
  'apps/studio/THIRD_PARTY_NOTICES.md': /thekashey@gmail\.com/g,
  // Part of a copyright line that has to stay as it is.
  'apps/web/src/components/ui/THIRD_PARTY_LICENSES.md': /team@latofonts\.com/g,
  'packages/firebase-auth/index.ts': googleSigner,
}

/** Names of the official world, which is a module of its own. The code that runs has to work for any world. Tests and documents may name them. */
const officialNames = new RegExp([
  // The world, its realms, places and factions.
  'anthromyth', 'astraman', 'luminia', 'dusk-shadow', 'rock-balance', '(?<![a-z])pyro(?![a-z])', '六重界域', '灵中启程', '阿斯忒曼', 'mistfen', '雾泽', 'ansomis', '安索弥斯',
  'chaos space', '混沌空间', 'stargazer', '观星殿', 'arithane', '灵算阁', 'sancuria', '圣枢院', 'order sect', '守序宗', 'yingji', '应机宗', 'zenith domain', 'slit-of-light', 'glaux',
  // Its people. The first three are also the characters with a plugin.
  '(?<![a-z])lynn(?![a-z])', '(?<![a-z])lyra(?![a-z])', '(?<![a-z])thera(?![a-z])', '琳恩', '莱拉', 'oravia', '奥拉维亚', 'valeria', 'oravita', 'oratruth', '谕真',
  // Its prologue and the files of it.
  'campaign[ _-]?(zero|0)\\b', 'campaignzero', 'falling[ -]star', '坠星', '圣谕', 'doubt in the oracle', 'oracle-(doubt|decree)', '/r2/intro/', 'v1/prologue/',
  // Its enemies.
  'corrupted-forest-wolf', 'abyss-(lizard|pirate)', 'crabman-deckhand', 'cursed-pirate', 'fire-demon-imp', 'forest-sprite', 'minotaur-berserker', 'swamp-slime', 'tentacle-corsair',
  'toxic-goblin', 'undead-pirate', 'venom-lizard', 'woodling-guardian',
].join('|'), 'gi')
const runs = /^(apps|packages|tools)\/(?!.*(\/(tests?|e2e|Tests)\/|\.(test|spec)\.\w+$|\.md$))/
/** The personalities of three characters stay a part of the framework for now: only worlds, scenes and games become modules.
 * These files are the plugins themselves, register them, or list their public pictures, and may name the three but nothing else of that world. */
const personalities = /^apps\/(codex-shell\/(plugins|marketplace)\/|codex-shell\/scripts\/build-plugin-packages\.ts$|codex-shell\/src\/shared\/pluginContext\.ts$|engine\/worker\/prompt-contract\.ts$|studio\/shared\/gallery\.ts$|web\/public\/assets\/characters\/(Lynn|Lyra)-)/
const personality = /lynn|lyra|thera|oravia|valeria/i
/** The line of a personality in the prompts, which says where that person comes from. */
const personalityPrompt = /^.*(name: anify-(lynn|lyra|thera)-persona|"(id|title|filePath)": "(persona\.|plugins\/anify-)(lynn|lyra|thera)).*$/gm

/** The names of the official world in the path or the text of a file that runs. */
export function officialWorld(path: string, bytes: Buffer): string[] {
  if (!runs.test(path)) return []
  const text = bytes.includes(0) ? '' : bytes.toString('utf8').replace(path === 'apps/engine/prompts/documents.json' ? personalityPrompt : /$^/, '')
    // The end of a line inside a JSON text, whose letter would join the next word.
    .replaceAll('\\n', '\n')
  const names = new Set(`${path}\n${text}`.match(officialNames)?.map((name) => name.toLowerCase()))
  return [...names].filter((name) => !(personalities.test(path) && personality.test(name))).map((name) => `${path}: name of the official world: ${name}`)
}

/** `size` is what Git publishes: for a file in LFS that is its pointer, although `bytes` may be the whole file. */
export function inspect(path: string, bytes: Buffer, size = bytes.length): string[] {
  const text = bytes.toString('latin1').replace(allowed[path] ?? /$^/, '')
  // The lock file quotes deprecation notices of npm packages, which name their authors.
  const addresses = path === 'pnpm-lock.yaml' ? [] : text.match(text.includes('\0') ? emailInBinary : email) ?? []
  return [
    ...(privateName.test(path) ? ['private file name'] : fileType.test(path) ? [] : ['file type is not in the list fileType of scripts/hygiene.ts']),
    ...(size > (roomModel.test(path) ? maxModelBytes : maxBytes) ? ['large file'] : []),
    ...content.filter(([, pattern]) => pattern.test(text)).map(([label]) => label),
    ...(addresses.some((address) => !placeholder.test(address)) ? ['email address'] : []),
  ].map((label) => `${path}: ${label}`)
}

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const tracked = execFileSync('git', ['ls-files', '-z', '--format=%(objectsize) %(path)'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)
  const problems = tracked.flatMap((entry) => {
    const [size, path] = [entry.slice(0, entry.indexOf(' ')), entry.slice(entry.indexOf(' ') + 1)]
    if (!existsSync(root + path)) return []
    const bytes = readFileSync(root + path)
    return [...inspect(path, bytes, Number(size)), ...officialWorld(path, bytes)]
  })
  if (tracked.length === 0) problems.push('no tracked files to inspect')
  if (problems.length > 0) {
    console.error(problems.join('\n'))
    process.exit(1)
  }
  console.log(`Hygiene passed: ${tracked.length} tracked files.`)
}

if (import.meta.main) main()
