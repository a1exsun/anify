import { GamePackageError, parseGameManifest, type GameManifest } from './manifest.ts'
import { readZip } from './zip.ts'

export type PackageFiles = Map<string, Uint8Array<ArrayBuffer>>

export const GAME_FILE_TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  png: 'image/png',
  webp: 'image/webp',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
}

export function extension(path: string): string {
  return path.slice(path.lastIndexOf('.') + 1)
}

const MAX_HTML_BYTES = 256 * 1024
const MAX_MANIFEST_BYTES = 16 * 1024

const HTML_TOKEN =
  /<!--(?!-?>)(?:(?!--)[^])*-->|<!doctype html>|<\/([a-z][a-z0-9-]*)\s*>|<([a-z][a-z0-9-]*)((?:\s+[a-z_:][\w:.-]*(?:\s*=\s*(?:"[^"<>]*"|'[^'<>]*'|[^\s"'=<>`]+))?)*)\s*\/?>|[^<]+/iy
const HTML_ATTRIBUTE =
  /([a-z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gi
const FORBIDDEN_TAGS = new Set(
  'applet base embed form frame frameset iframe object portal style'.split(' ')
)
// crossorigin and integrity need CORS, which the isolated origin never grants.
const FORBIDDEN_ATTRIBUTES = new Set(
  'action archive background crossorigin data formaction http-equiv imagesrcset integrity manifest ping poster srcdoc srcset style xlink:href'.split(
    ' '
  )
)

// Early feedback for creators, not a security boundary: code can always be
// obfuscated. The isolated origin's CSP and sandbox are what enforce these rules.
const FORBIDDEN_SCRIPT: Array<[RegExp, string]> = [
  [/\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(/, 'eval or Function'],
  [
    /\bimport\s*\(|\bimport\.meta\b|\bimportScripts\b|(?:^|[;}\n])\s*(?:import\s*["'{*]|import\s+[\w$]|export\s*[{*]|export\s+(?:default|const|let|var|function|class|async)\b)/,
    'module loading',
  ],
  [
    /(?<![\w$.])fetch\s*\(|\b(?:window|self|globalThis)\.fetch\b|\b(?:XMLHttpRequest|WebSocket|WebTransport|EventSource|RTCPeerConnection|sendBeacon)\b/,
    'network access',
  ],
  [
    /\b(?:localStorage|sessionStorage|indexedDB|serviceWorker)\b|\bdocument\.cookie\b/,
    'browser storage',
  ],
]

function isImage(type: string, bytes: Uint8Array): boolean {
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.subarray(start, end))
  if (type === 'image/png') return ascii(0, 8) === '\x89PNG\r\n\x1a\n'
  if (type === 'image/jpeg') return ascii(0, 3) === '\xff\xd8\xff'
  return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
}

function checkHtml(html: string, files: PackageFiles): string[] {
  const issues = new Set<string>()
  const report = (message: string) => issues.add(`index.html: ${message}`)
  const isFile = (value: string, pattern: RegExp) =>
    files.has(value.replace(/^\.\//, '')) && pattern.test(value)
  let scripts = 0
  let openScript = false
  HTML_TOKEN.lastIndex = 0
  while (HTML_TOKEN.lastIndex < html.length) {
    const token = HTML_TOKEN.exec(html)
    if (!token) return [...issues, 'index.html: malformed or unsupported markup']
    const [text, closing, opening, rawAttributes = ''] = token
    if (openScript) {
      if (closing?.toLowerCase() === 'script') openScript = false
      else if (text.trim()) {
        report('inline scripts are not allowed')
        return [...issues]
      }
      continue
    }
    if (!opening) continue
    const tag = opening.toLowerCase()
    if (FORBIDDEN_TAGS.has(tag)) report(`<${tag}> is not allowed`)
    const attributes = new Map<string, string>()
    for (const match of rawAttributes.matchAll(HTML_ATTRIBUTE)) {
      const name = match[1].toLowerCase()
      if (attributes.has(name)) report(`duplicate ${name} attribute`)
      attributes.set(name, match[2] ?? match[3] ?? match[4] ?? '')
      if (name.startsWith('on') || FORBIDDEN_ATTRIBUTES.has(name)) {
        report(`the ${name} attribute is not allowed`)
      }
    }
    const src = attributes.get('src')
    const href = attributes.get('href')
    if (tag === 'script') {
      openScript = true
      scripts++
      const type = attributes.get('type')
      if (type !== undefined && type.toLowerCase() !== 'text/javascript') {
        report('only classic scripts are allowed')
      }
      if (src === undefined) report('inline scripts are not allowed')
      else if (!isFile(src, /\.js$/)) report(`script ${src} is not a package file`)
    } else if (src !== undefined && !isFile(src, /\.(?:png|webp|jpe?g)$/)) {
      report(`src ${src} is not a package image`)
    }
    if (tag === 'link') {
      const rel = attributes.get('rel')?.toLowerCase()
      const pattern = rel === 'stylesheet' ? /\.css$/ : /\.(?:png|webp|jpe?g)$/
      if (rel !== 'stylesheet' && rel !== 'icon') report('only stylesheet and icon links are allowed')
      else if (!href || !isFile(href, pattern)) report(`link ${href} is not a package file`)
    } else if (href !== undefined && !href.startsWith('#')) {
      report(`href ${href} is not allowed`)
    }
  }
  if (scripts !== 1 || openScript) report('must load exactly one external script')
  return [...issues]
}

function checkCss(path: string, css: string, files: PackageFiles): string[] {
  const issues: string[] = []
  if (/@import\b/i.test(css)) issues.push(`${path}: @import is not allowed`)
  for (const match of css.matchAll(/\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi)) {
    const reference = (match[1] ?? match[2] ?? match[3]).trim()
    if (reference.startsWith('#')) continue
    const safe = /^[A-Za-z0-9_.-][A-Za-z0-9_./-]*$/.test(reference)
    const target = safe && new URL(reference, `https://package.invalid/${path}`).pathname.slice(1)
    if (!target || !files.has(target)) {
      issues.push(`${path}: url(${reference.slice(0, 80)}) is not a package file`)
    }
  }
  return issues
}

export async function validateGamePackage(
  archive: Uint8Array<ArrayBuffer>
): Promise<{ manifest: GameManifest; files: PackageFiles }> {
  const files = await readZip(archive)
  const issues: string[] = []
  const text = (path: string, limit = Infinity): string | null => {
    const bytes = files.get(path)
    if (!bytes) issues.push(`${path}: is required at the ZIP root`)
    else if (bytes.length > limit) issues.push(`${path}: is larger than ${limit / 1024} KiB`)
    else {
      try {
        const value = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        if (!value.includes('\0')) return value
      } catch {
        // Reported below together with embedded NUL characters.
      }
      issues.push(`${path}: is not valid UTF-8 text`)
    }
    return null
  }

  const manifestText = text('manifest.json', MAX_MANIFEST_BYTES)
  const html = text('index.html', MAX_HTML_BYTES)
  if (manifestText === null || html === null) throw new GamePackageError(issues)
  const manifest = parseGameManifest(manifestText)
  files.delete('manifest.json')

  for (const [path, bytes] of files) {
    const kind = extension(path)
    if (!Object.hasOwn(GAME_FILE_TYPES, kind) || (kind === 'html' && path !== 'index.html')) {
      issues.push(`${path}: file type is not allowed`)
    } else if (kind === 'js') {
      const script = text(path)
      for (const [pattern, label] of FORBIDDEN_SCRIPT) {
        if (script && pattern.test(script)) issues.push(`${path}: ${label} is not allowed`)
      }
    } else if (kind === 'css') {
      issues.push(...checkCss(path, text(path) ?? '', files))
    } else if (kind !== 'html' && !isImage(GAME_FILE_TYPES[kind], bytes)) {
      issues.push(`${path}: content is not ${GAME_FILE_TYPES[kind]}`)
    }
  }
  if ([...files.keys()].filter((path) => path.endsWith('.js')).length !== 1) {
    issues.push('The package must contain exactly one JavaScript bundle')
  }
  issues.push(...checkHtml(html, files))
  if (issues.length) throw new GamePackageError(issues.slice(0, 50))
  return { manifest, files }
}
