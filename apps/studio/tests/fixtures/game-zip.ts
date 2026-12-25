/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs'
import { crc32, deflateRawSync } from 'node:zlib'

export type ZipEntry = {
  name: string
  data?: string | Uint8Array
  /** Overrides used to forge metadata. */
  flags?: number
  method?: number
  attributes?: number
  extra?: Buffer
  descriptor?: boolean
  compressed?: Uint8Array
  centralName?: string
  centralSize?: number
  centralCrc?: number
  localSize?: number
  offset?: number
}

export type ZipOptions = { prefix?: Buffer; gap?: Buffer; suffix?: Buffer; count?: number }

export function buildZip(entries: ZipEntry[], options: ZipOptions = {}) {
  const locals: Buffer[] = [options.prefix ?? Buffer.alloc(0)]
  const centrals: Buffer[] = []
  let offset = locals[0].length
  for (const entry of entries) {
    const data = Buffer.from(entry.data ?? '')
    const method = entry.method ?? (data.length ? 8 : 0)
    const body = Buffer.from(entry.compressed ?? (method === 8 ? deflateRawSync(data) : data))
    const flags = entry.flags ?? (entry.descriptor ? 8 : 0)
    const extra = entry.extra ?? Buffer.alloc(0)
    const checksum = crc32(data)
    const name = Buffer.from(entry.name)
    const centralName = Buffer.from(entry.centralName ?? entry.name)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(flags, 6)
    local.writeUInt16LE(method, 8)
    if (!entry.descriptor) {
      local.writeUInt32LE(checksum, 14)
      local.writeUInt32LE(body.length, 18)
      local.writeUInt32LE(entry.localSize ?? entry.centralSize ?? data.length, 22)
    }
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(extra.length, 28)
    const descriptor = Buffer.alloc(entry.descriptor ? 16 : 0)
    if (entry.descriptor) {
      descriptor.writeUInt32LE(0x08074b50, 0)
      descriptor.writeUInt32LE(checksum, 4)
      descriptor.writeUInt32LE(body.length, 8)
      descriptor.writeUInt32LE(data.length, 12)
    }
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(0x0314, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(flags, 8)
    central.writeUInt16LE(method, 10)
    central.writeUInt32LE(entry.centralCrc ?? checksum, 16)
    central.writeUInt32LE(body.length, 20)
    central.writeUInt32LE(entry.centralSize ?? data.length, 24)
    central.writeUInt16LE(centralName.length, 28)
    central.writeUInt16LE(extra.length, 30)
    central.writeUInt32LE(entry.attributes ?? 0, 38)
    central.writeUInt32LE(entry.offset ?? offset, 42)
    centrals.push(central, centralName, extra)
    const record = Buffer.concat([local, name, extra, body, descriptor])
    locals.push(record)
    offset += record.length
  }
  locals.push(options.gap ?? Buffer.alloc(0))
  offset += options.gap?.length ?? 0
  const directory = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(options.count ?? entries.length, 8)
  end.writeUInt16LE(options.count ?? entries.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return new Uint8Array(
    Buffer.concat([...locals, directory, end, options.suffix ?? Buffer.alloc(0)])
  )
}

const root = new URL('./minimal-game/', import.meta.url)

/** The minimal legal package, with optional file replacements (null removes one). */
export function minimalGame(
  changes: Record<string, string | Uint8Array | null> = {},
  manifest: Record<string, unknown> = {}
): ZipEntry[] {
  const files: Record<string, string | Uint8Array | null> = {}
  for (const path of readdirSync(root, { recursive: true }).map(String).sort()) {
    if (/\.[a-z]+$/.test(path)) files[path] = readFileSync(new URL(path, root))
  }
  files['manifest.json'] = JSON.stringify({
    ...JSON.parse(String(files['manifest.json'])),
    ...manifest,
  })
  return Object.entries({ ...files, ...changes }).flatMap(([name, data]) =>
    data === null ? [] : [{ name, data }]
  )
}
