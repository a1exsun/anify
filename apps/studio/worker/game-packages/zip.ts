/// <reference types="node" />
import { crc32, createInflateRaw } from 'node:zlib'
import { GamePackageError } from './manifest.ts'

const MiB = 1024 * 1024
export const MAX_ARCHIVE_BYTES = 10 * MiB
export const MAX_TOTAL_BYTES = 32 * MiB
export const MAX_FILE_BYTES = 8 * MiB
export const MAX_FILES = 256
// Directory records carry no content but still have to be bounded.
const MAX_ENTRIES = MAX_FILES * 2

const EOCD_SIZE = 22
const CENTRAL_SIZE = 46
const LOCAL_SIZE = 30
const FLAG_DESCRIPTOR = 0x0008
// Deflate level hints, data descriptor and UTF-8 names. Encryption, patches and
// masked headers are everything else.
const ALLOWED_FLAGS = 0x0806 | FLAG_DESCRIPTOR
// Timestamps and Unix ids only. ZIP64, AES and Unicode path overrides are refused.
const ALLOWED_EXTRAS = new Set([0x000a, 0x5455, 0x5855, 0x7855, 0x7875])
const SEGMENT = /^[A-Za-z0-9_-](?:[A-Za-z0-9._-]*[A-Za-z0-9_-])?$/

type Entry = {
  name: string
  directory: boolean
  flags: number
  method: number
  crc: number
  compressed: number
  size: number
  offset: number
}

function fail(message: string): never {
  throw new GamePackageError([message])
}

function checkExtras(view: DataView, start: number, length: number, name: string) {
  const end = start + length
  let at = start
  while (at < end) {
    if (end - at < 4) fail(`${name}: malformed ZIP extra field`)
    const id = view.getUint16(at, true)
    if (!ALLOWED_EXTRAS.has(id)) {
      fail(`${name}: unsupported ZIP extra field 0x${id.toString(16)}`)
    }
    at += 4 + view.getUint16(at + 2, true)
  }
  if (at !== end) fail(`${name}: malformed ZIP extra field`)
}

function readName(bytes: Uint8Array<ArrayBuffer>): string {
  if (!bytes.length || bytes.length > 200 || bytes.some((b) => b < 0x20 || b > 0x7e)) {
    fail('ZIP entry names must be 1-200 printable ASCII characters')
  }
  const name = String.fromCharCode(...bytes)
  const path = name.endsWith('/') ? name.slice(0, -1) : name
  if (!path.split('/').every((segment) => SEGMENT.test(segment))) {
    fail(`${JSON.stringify(name)}: unsafe or hidden path`)
  }
  return name
}

/** Refuses duplicates, names that differ only by case, and file/folder clashes. */
function checkCollisions(entries: Entry[]) {
  const seen = new Map<string, string>()
  const explicit = new Set<string>()
  for (const { name, directory } of entries) {
    if (explicit.has(name)) fail(`${name}: duplicate ZIP entry`)
    explicit.add(name)
    const parts = (directory ? name.slice(0, -1) : name).split('/')
    parts.forEach((_, index) => {
      const isFolder = directory || index < parts.length - 1
      const path = parts.slice(0, index + 1).join('/') + (isFolder ? '/' : '')
      const key = parts.slice(0, index + 1).join('/').toLowerCase()
      const previous = seen.get(key)
      if (previous !== undefined && previous !== path) {
        fail(`${path}: collides with ${previous}`)
      }
      seen.set(key, path)
    })
  }
}

function readCentralDirectory(bytes: Uint8Array<ArrayBuffer>, view: DataView) {
  const eocd = bytes.length - EOCD_SIZE
  // Comments and trailing bytes are refused, so the record has one location.
  if (eocd < 0 || view.getUint32(eocd, true) !== 0x06054b50 || view.getUint16(eocd + 20, true)) {
    fail('The file is not a plain ZIP archive')
  }
  const count = view.getUint16(eocd + 10, true)
  const size = view.getUint32(eocd + 12, true)
  const start = view.getUint32(eocd + 16, true)
  if (view.getUint32(eocd + 4, true) || view.getUint16(eocd + 8, true) !== count) {
    fail('Multi-disk ZIP archives are not supported')
  }
  if (!count || count > MAX_ENTRIES) fail(`The ZIP must hold 1-${MAX_FILES} files`)
  if (start + size !== eocd) fail('The ZIP central directory is inconsistent')

  const entries: Entry[] = []
  let at = start
  for (let index = 0; index < count; index++) {
    if (at + CENTRAL_SIZE > eocd || view.getUint32(at, true) !== 0x02014b50) {
      fail('The ZIP central directory is inconsistent')
    }
    const nameLength = view.getUint16(at + 28, true)
    const extraLength = view.getUint16(at + 30, true)
    const next = at + CENTRAL_SIZE + nameLength + extraLength
    if (next > eocd) fail('The ZIP central directory is inconsistent')
    const name = readName(bytes.subarray(at + CENTRAL_SIZE, at + CENTRAL_SIZE + nameLength))
    checkExtras(view, at + CENTRAL_SIZE + nameLength, extraLength, name)
    const entry: Entry = {
      name,
      directory: name.endsWith('/'),
      flags: view.getUint16(at + 8, true),
      method: view.getUint16(at + 10, true),
      crc: view.getUint32(at + 16, true),
      compressed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
    }
    if (entry.flags & 1) fail(`${name}: encrypted entries are not allowed`)
    if (entry.flags & ~ALLOWED_FLAGS) fail(`${name}: unsupported ZIP flags`)
    if (entry.method !== 0 && entry.method !== 8) fail(`${name}: unsupported compression method`)
    if (view.getUint16(at + 32, true) || view.getUint16(at + 34, true)) {
      fail(`${name}: entry comments and multi-disk entries are not allowed`)
    }
    const attributes = view.getUint32(at + 38, true)
    const type = attributes >>> 28
    // Unix file type: 0 = unset, 4 = folder, 8 = regular file. 0x400 is a Windows
    // reparse point and 0x10 a DOS folder.
    if (
      (type !== 0 && type !== (entry.directory ? 4 : 8)) ||
      attributes & 0x400 ||
      (attributes & 0x10 && !entry.directory)
    ) {
      fail(`${name}: links and special files are not allowed`)
    }
    if (entry.directory && (entry.size || entry.compressed > 2)) {
      fail(`${name}: folder entries must be empty`)
    }
    if (entry.size > MAX_FILE_BYTES) fail(`${name}: exceeds 8 MiB after extraction`)
    if (entry.method === 0 && entry.size !== entry.compressed) {
      fail(`${name}: ZIP metadata does not match the content`)
    }
    entries.push(entry)
    at = next
  }
  if (at !== eocd) fail('The ZIP central directory is inconsistent')
  return { entries, start }
}

/** Checks the local record against the central one and returns the content range. */
function locate(bytes: Uint8Array<ArrayBuffer>, view: DataView, entry: Entry, limit: number) {
  const { name, offset: at } = entry
  const forged = () => fail(`${name}: ZIP metadata does not match the content`)
  if (at + LOCAL_SIZE > limit || view.getUint32(at, true) !== 0x04034b50) forged()
  const nameLength = view.getUint16(at + 26, true)
  const extraLength = view.getUint16(at + 28, true)
  const start = at + LOCAL_SIZE + nameLength + extraLength
  let end = start + entry.compressed
  if (end > limit) forged()
  const localName = bytes.subarray(at + LOCAL_SIZE, at + LOCAL_SIZE + nameLength)
  if (
    localName.length !== name.length ||
    localName.some((byte, index) => byte !== name.charCodeAt(index)) ||
    view.getUint16(at + 6, true) !== entry.flags ||
    view.getUint16(at + 8, true) !== entry.method
  ) {
    forged()
  }
  checkExtras(view, at + LOCAL_SIZE + nameLength, extraLength, name)
  const expected = [entry.crc, entry.compressed, entry.size]
  const matches = (position: number) =>
    expected.every((value, index) => view.getUint32(position + index * 4, true) === value)
  const data = bytes.subarray(start, end)
  if (entry.flags & FLAG_DESCRIPTOR) {
    const blank = [14, 18, 22].every((field) => view.getUint32(at + field, true) === 0)
    if (!blank && !matches(at + 14)) forged()
    if (end + 16 <= limit && view.getUint32(end, true) === 0x08074b50 && matches(end + 4)) {
      end += 16
    } else if (end + 12 <= limit && matches(end)) {
      end += 12
    } else {
      forged()
    }
  } else if (!matches(at + 14)) {
    forged()
  }
  return { data, end }
}

/**
 * Inflates in bounded chunks and stops at the first byte past the declared size.
 * node:zlib honours reader backpressure; DecompressionStream in workerd buffers
 * the whole expansion of a write, which would let a bomb exhaust the isolate.
 */
async function inflate(data: Uint8Array, entry: Entry): Promise<Uint8Array<ArrayBuffer>> {
  const output = new Uint8Array(entry.size)
  const stream = createInflateRaw()
  let size = 0
  try {
    stream.end(data)
    for await (const chunk of stream as AsyncIterable<Uint8Array>) {
      if (size + chunk.length > entry.size) {
        fail(`${entry.name}: expands beyond its declared size`)
      }
      output.set(chunk, size)
      size += chunk.length
    }
  } catch (error) {
    if (error instanceof GamePackageError) throw error
    fail(`${entry.name}: compressed data is corrupt`)
  }
  if (size !== entry.size || stream.bytesWritten !== data.length) {
    fail(`${entry.name}: ZIP metadata does not match the content`)
  }
  return output
}

/** Extracts an untrusted archive in memory. Nothing is written anywhere. */
export async function readZip(bytes: Uint8Array<ArrayBuffer>): Promise<Map<string, Uint8Array<ArrayBuffer>>> {
  if (bytes.length > MAX_ARCHIVE_BYTES) fail('The ZIP exceeds 10 MiB')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const { entries, start } = readCentralDirectory(bytes, view)
  checkCollisions(entries)
  const files = entries.filter((entry) => !entry.directory)
  if (files.length > MAX_FILES) fail(`The ZIP holds more than ${MAX_FILES} files`)
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_BYTES) {
    fail('The ZIP exceeds 32 MiB after extraction')
  }

  // Records must tile the archive exactly: no hidden, overlapping or stray data.
  const result = new Map<string, Uint8Array<ArrayBuffer>>()
  let cursor = 0
  for (const entry of entries.sort((a, b) => a.offset - b.offset)) {
    if (entry.offset !== cursor) fail('The ZIP has overlapping or unlisted data')
    const { data, end } = locate(bytes, view, entry, start)
    cursor = end
    const content = entry.method === 8 ? await inflate(data, entry) : data
    if (crc32(content) !== entry.crc) fail(`${entry.name}: checksum mismatch`)
    if (!entry.directory) result.set(entry.name, content)
  }
  if (cursor !== start) fail('The ZIP has overlapping or unlisted data')
  return result
}
