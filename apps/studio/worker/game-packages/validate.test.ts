/// <reference types="node" />
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'
import { z } from 'zod'
import { describe, expect, it } from 'vitest'
import { buildZip, minimalGame, type ZipEntry } from '../../tests/fixtures/game-zip.ts'
import { GamePackageError, gameManifestV1 } from './manifest.ts'
import { validateGamePackage } from './validate.ts'
import { MAX_ARCHIVE_BYTES, readZip } from './zip.ts'

async function issues(archive: Uint8Array<ArrayBuffer>): Promise<string> {
  try {
    await validateGamePackage(archive)
  } catch (error) {
    if (error instanceof GamePackageError) return error.issues.join('\n')
    throw error
  }
  return 'accepted'
}
const withEntry = (entry: ZipEntry) => buildZip([...minimalGame(), entry])
const withFiles = (changes: Record<string, string | Uint8Array | null>) =>
  buildZip(minimalGame(changes))
const extra = (id: number) => {
  const bytes = Buffer.alloc(8)
  bytes.writeUInt16LE(id, 0)
  bytes.writeUInt16LE(4, 2)
  return bytes
}
const html = (head: string, body = '') =>
  `<!doctype html><html><head><script src="game.js"></script>${head}</head><body>${body}</body></html>`

it('publishes the same manifest contract as the shared JSON schema', () => {
  const schema = JSON.parse(
    readFileSync(
      new URL('../../shared/game-package-manifest.v1.schema.json', import.meta.url),
      'utf8'
    )
  )
  expect(schema).toEqual(z.toJSONSchema(gameManifestV1))
})

describe('accepted archives', () => {
  it('extracts the minimal package without its manifest', async () => {
    const { manifest, files } = await validateGamePackage(buildZip(minimalGame()))
    expect(manifest).toMatchObject({ id: 'minimal-game', version: '1.0.0', title: '最小示例' })
    expect([...files.keys()].sort()).toEqual([
      'game.css',
      'game.js',
      'images/tile.png',
      'index.html',
    ])
    expect(Buffer.from(files.get('game.js')!).toString()).toContain('anify.game.ready')
  })

  it('accepts data descriptors, folder entries, stored files and timestamps', async () => {
    const entries: ZipEntry[] = minimalGame().map((entry, index) => ({
      ...entry,
      descriptor: index % 2 === 0,
      method: index % 2 ? 0 : 8,
      extra: extra(0x5455),
      attributes: (0o100644 << 16) >>> 0,
    }))
    entries.unshift({ name: 'images/', attributes: ((0o40755 << 16) | 0x10) >>> 0 })
    expect(await issues(buildZip(entries))).toBe('accepted')
  })

  it('accepts an archive made by the system zip tool', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'game-zip-'))
    try {
      const target = join(folder, 'game.zip')
      execFileSync('zip', ['-qr', target, '.'], {
        cwd: fileURLToPath(new URL('../../tests/fixtures/minimal-game', import.meta.url)),
      })
      expect(await issues(new Uint8Array(readFileSync(target)))).toBe('accepted')
    } finally {
      rmSync(folder, { recursive: true })
    }
  })
})

describe('archive attacks', () => {
  it.each([
    '../evil.js',
    'images/../../evil.js',
    '/evil.js',
    'C:/evil.js',
    'images\\evil.js',
    './evil.js',
    'images//evil.png',
    '.hidden.png',
    '__MACOSX/._game.js',
    'images/evil.png.',
    'im%2e%2e/evil.png',
    'a b.png',
  ])('refuses the path %s', async (name) => {
    expect(await issues(withEntry({ name, data: 'x' }))).toContain('unsafe or hidden path')
  })

  it.each(['图.png', 'evil\0.png', ''])('refuses the name %j', async (name) => {
    expect(await issues(withEntry({ name, data: 'x' }))).toContain('printable ASCII')
  })

  it.each([
    ['a duplicate', 'game.js', 'duplicate ZIP entry'],
    ['a case collision', 'GAME.js', 'collides with'],
    ['a folder case collision', 'Images/other.png', 'collides with'],
    ['a file used as a folder', 'game.js/x.png', 'collides with'],
    ['a file named like a folder', 'images', 'collides with'],
  ])('refuses %s', async (_label, name, message) => {
    expect(await issues(withEntry({ name, data: 'x' }))).toContain(message)
  })

  it.each([
    ['a symlink', { attributes: (0o120777 << 16) >>> 0 }, 'links and special files'],
    ['a device', { attributes: (0o20666 << 16) >>> 0 }, 'links and special files'],
    ['a reparse point', { attributes: 0x400 }, 'links and special files'],
    ['a folder posing as a file', { attributes: 0x10 }, 'links and special files'],
    ['encryption', { flags: 1 }, 'encrypted'],
    ['strong encryption', { flags: 0x40 }, 'unsupported ZIP flags'],
    ['a masked header', { flags: 0x2000 }, 'unsupported ZIP flags'],
    ['AES encryption', { extra: extra(0x9901) }, 'extra field 0x9901'],
    ['ZIP64 metadata', { extra: extra(0x0001) }, 'extra field 0x1'],
    ['a Unicode path override', { extra: extra(0x7075) }, 'extra field 0x7075'],
    ['an unknown method', { method: 12 }, 'unsupported compression method'],
    ['a second name', { centralName: 'fine.png', name: 'evil.png' }, 'does not match'],
    ['a forged local size', { localSize: 2 }, 'does not match'],
    ['a forged checksum', { centralCrc: 1 }, 'does not match'],
    ['a forged offset', { offset: 0 }, 'overlapping'],
    ['an understated size', { centralSize: 10, data: 'x'.repeat(5000) }, 'beyond its declared size'],
    ['an overstated size', { centralSize: 9000, data: 'x'.repeat(5000) }, 'does not match'],
    ['corrupt data', { compressed: Buffer.from([0xff, 0xff, 0xff]) }, 'corrupt'],
    [
      'bytes after the deflate stream',
      { compressed: Buffer.concat([deflateRawSync('x'), Buffer.from('hidden')]) },
      'does not match',
    ],
  ])('refuses %s', async (_label, entry, message) => {
    expect(await issues(withEntry({ name: 'extra.png', data: 'x', ...entry }))).toContain(message)
  })

  it('refuses hidden, trailing and miscounted data', async () => {
    const junk = Buffer.from('junk')
    expect(await issues(buildZip(minimalGame(), { prefix: junk }))).toContain('unlisted data')
    expect(await issues(buildZip(minimalGame(), { gap: junk }))).toContain('unlisted data')
    expect(await issues(buildZip(minimalGame(), { suffix: junk }))).toContain('not a plain ZIP')
    expect(await issues(buildZip(minimalGame(), { count: 2 }))).toContain('inconsistent')
    expect(await issues(new Uint8Array(0))).toContain('not a plain ZIP')
    expect(await issues(new TextEncoder().encode('<html>'.repeat(20)))).toContain('not a plain ZIP')
  })

  it('stops bombs at the declared size and refuses oversized declarations', async () => {
    const bomb = deflateRawSync(Buffer.alloc(16 * 1024 * 1024))
    const entry = { name: 'bomb.png', data: 'x', compressed: bomb }
    expect(await issues(withEntry({ ...entry, centralSize: 1024 }))).toContain('beyond its declared')
    expect(await issues(withEntry({ ...entry, centralSize: 16 << 20 }))).toContain('exceeds 8 MiB')
    const many = Array.from({ length: 5 }, (_, i) => ({
      name: `big${i}.png`,
      data: 'x',
      centralSize: 7 << 20,
    }))
    expect(await issues(buildZip([...minimalGame(), ...many]))).toContain('exceeds 32 MiB')
    expect(await issues(new Uint8Array(MAX_ARCHIVE_BYTES + 1))).toContain('exceeds 10 MiB')
  })

  it('never crashes on a damaged archive and never takes changed files from it', async () => {
    // One small entry of each kind, because every byte costs three reads.
    const pack = { extra: extra(0x5455), attributes: 0 }
    const archive = buildZip([
      { name: 'a.html', data: 'deflated', ...pack },
      { name: 'b/c.js', data: 'streamed', ...pack, descriptor: true },
      { name: 'd.png', data: 'stored', method: 0 },
      { name: 'folder/' },
    ])
    const original = await readZip(archive.slice())
    const wrong: string[] = []
    const probe = async (label: string, damaged: Uint8Array<ArrayBuffer>) => {
      try {
        expect(await readZip(damaged)).toEqual(original)
      } catch (error) {
        if (!(error instanceof GamePackageError)) wrong.push(`${label}: ${error}`)
      }
    }
    for (let at = 0; at < archive.length; at++) {
      await probe(`cut at ${at}`, archive.slice(0, at))
      for (const bits of [1, 0xff]) {
        const damaged = archive.slice()
        damaged[at] ^= bits
        await probe(`byte ${at} ^ ${bits}`, damaged)
      }
    }
    expect(wrong).toEqual([])
  })

  it('limits the number of files', async () => {
    const files = (count: number) =>
      buildZip(Array.from({ length: count }, (_, i) => ({ name: `f${i}.png`, data: 'x' })))
    expect(await issues(files(257))).toContain('more than 256 files')
    expect(await issues(files(600))).toContain('1-256 files')
  })
})

describe('package content', () => {
  it.each([
    [{ schemaVersion: 2 }, 'schemaVersion'],
    [{ id: 'Riichi' }, '.id'],
    [{ id: '1riichi' }, '.id'],
    [{ id: 'a'.repeat(49) }, '.id'],
    [{ version: '1.0' }, '.version'],
    [{ version: '1.0.0-beta' }, '.version'],
    [{ version: '1.01.0' }, '.version'],
    [{ title: ' ' }, '.title'],
    [{ title: '' }, '.title'],
    [{ title: 'a\u202eb' }, '.title'],
    [{ entry: 'other.html' }, '.entry'],
    [{ permissions: ['camera'] }, 'permissions'],
  ])('refuses the manifest %j', async (change, message) => {
    expect(await issues(buildZip(minimalGame({}, change)))).toContain(message)
  })

  it.each([
    ['manifest.json', 'is required'],
    ['index.html', 'is required'],
    ['game.js', 'exactly one JavaScript bundle'],
  ])('requires %s', async (name, message) => {
    expect(await issues(withFiles({ [name]: null }))).toContain(message)
  })

  it.each([
    ['a second bundle', { 'b.js': '1' }, 'exactly one JavaScript bundle'],
    ['a second page', { 'b.html': '<p>' }, 'b.html: file type'],
    ['an SVG', { 'b.svg': '<svg/>' }, 'b.svg: file type'],
    ['a WebAssembly file', { 'b.wasm': 'x' }, 'b.wasm: file type'],
    ['a name without extension', { constructor: 'x' }, 'constructor: file type'],
    ['an uppercase extension', { 'b.PNG': 'x' }, 'b.PNG: file type'],
    ['a fake image', { 'b.png': '<script>' }, 'content is not image/png'],
    ['a fake WebP', { 'b.webp': 'RIFFxxxxWAVE' }, 'content is not image/webp'],
    ['a PNG named like a JPEG', { 'b.jpg': '\x89PNG\r\n\x1a\n' }, 'content is not image/jpeg'],
    ['a page of more than 256 KiB', { 'index.html': 'x'.repeat((256 << 10) + 1) }, 'larger than 256 KiB'],
    ['a manifest of more than 16 KiB', { 'manifest.json': ' '.repeat((16 << 10) + 1) }, 'larger than 16 KiB'],
    ['binary text', { 'game.js': new Uint8Array([0xff, 0xfe]) }, 'valid UTF-8'],
    ['a broken manifest', { 'manifest.json': '{' }, 'not valid JSON'],
    ['a CSS import', { 'game.css': '@import "x.css";' }, '@import'],
    ['a remote CSS image', { 'game.css': 'a{background:url(https://x.test/a.png)}' }, 'package file'],
    ['a CSS data URL', { 'game.css': 'a{background:url("data:image/png,x")}' }, 'package file'],
  ])('refuses %s', async (_label, files, message) => {
    expect(await issues(withFiles(files as Record<string, string>))).toContain(message)
  })

  it('accepts every permitted kind of image', async () => {
    const images = {
      'a.jpg': new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
      'b.jpeg': new Uint8Array([0xff, 0xd8, 0xff, 0xe1]),
      'c.webp': 'RIFFxxxxWEBP',
    }
    expect(await issues(withFiles(images))).toBe('accepted')
  })

  it.each([
    'eval("1")',
    'new Function("return 1")()',
    'import("./x.js")',
    'import x from "./x.js"',
    'let a=1;export{a};',
    'fetch("/x")',
    'window.fetch("/x")',
    'new XMLHttpRequest',
    'new WebSocket("wss://x")',
    'new RTCPeerConnection',
    'navigator.sendBeacon("/x")',
    'localStorage.x=1',
    'indexedDB.open("x")',
    'document.cookie="a=1"',
    'navigator.serviceWorker.register("x")',
  ])('refuses the script %s', async (script) => {
    expect(await issues(withFiles({ 'game.js': script }))).toContain('is not allowed')
  })

  it('does not mistake similar names for forbidden calls', async () => {
    const script = 'const prefetch=()=>1;prefetch();cache.fetch("a");medieval(1);isFunction(2);important(3)'
    expect(await issues(withFiles({ 'game.js': script }))).toBe('accepted')
  })

  it.each([
    ['<script>alert(1)</script>', 'inline scripts'],
    ['<script src="https://x.test/a.js"></script>', 'not a package file'],
    ['<style>a{}</style>', '<style>'],
    ['<base href="https://x.test/">', '<base>'],
    ['<meta http-equiv="refresh" content="0;url=https://x.test">', 'http-equiv'],
    ['<link rel="preconnect" href="https://x.test">', 'only stylesheet and icon'],
    ['<link rel="stylesheet" href="//x.test/a.css">', 'not a package file'],
    ['<form action="https://x.test"></form>', '<form>'],
    ['<iframe src="game.js"></iframe>', '<iframe>'],
    ['<IFRAME srcdoc="x"></IFRAME>', '<iframe>'],
    ['<object data="game.js"></object>', '<object>'],
    ['<img src="https://x.test/a.png">', 'not a package image'],
    ['<img src="images/tile.png" onload="x()">', 'onload'],
    ['<img/onerror=alert(1) src=x>', 'malformed'],
    ['<img src="images/tile.png" src="https://x.test/a.png">', 'duplicate src'],
    ['<p style="color:red">', 'style attribute'],
    ['<a href="https://x.test">x</a>', 'href'],
    ['<a href="javascript:x">x</a>', 'href'],
    ['<!--><script>alert(1)</script>-->', 'malformed'],
    ['<p title="a>b">', 'malformed'],
    ['<p', 'malformed'],
  ])('refuses the markup %s', async (markup, message) => {
    expect(await issues(withFiles({ 'index.html': html('', markup) }))).toContain(message)
  })

  it.each([
    '<script type="module" src="game.js"></script>',
    '<script crossorigin src="game.js"></script>',
    '<script src="game.js">alert(1)</script>',
    '<script src="game.js">',
    '<script src="/game.js"></script>',
    '<p>no script</p>',
  ])('refuses the script tag %s', async (markup) => {
    expect(await issues(withFiles({ 'index.html': `<!doctype html>${markup}` }))).not.toBe('accepted')
  })
})
