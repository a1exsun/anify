import { checkWorld, type WorldSource } from '@anify/module-contract/check'

export interface PublishedWorldBundle extends WorldSource {
  revision: number
  publishedAt: string
  sourceHash: string
}

export class ContentValidationError extends Error {
  readonly issues: string[]

  constructor(issues: string[]) {
    super(issues.join('\n'))
    this.name = 'ContentValidationError'
    this.issues = issues
  }
}

/** Throws what is wrong with a draft, or with a world that is to be published. */
export function validateWorldSource(
  input: unknown,
  { publication = false, worldId }: { publication?: boolean; worldId?: string } = {}
): WorldSource {
  const issues = checkWorld(input, { publication })
  if (issues.length > 0) throw new ContentValidationError(issues)
  const source = input as WorldSource
  if (worldId && source.worldId !== worldId) {
    throw new ContentValidationError([`worldId must equal ${worldId}`])
  }
  return source
}

/** The name under which Studio lists a world. */
export const worldName = (source: WorldSource) =>
  (source.locales.zh.metadata.world as { name: string }).name

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value)
  )
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')
}

export async function buildPublishedBundle(
  source: WorldSource,
  revision: number,
  publishedAt: string
): Promise<{ bundle: PublishedWorldBundle; serialized: string }> {
  const sourceHash = await sha256(JSON.stringify(source))
  const { schemaVersion, worldId, locales } = source
  const bundle: PublishedWorldBundle = {
    schemaVersion,
    worldId,
    revision,
    publishedAt,
    sourceHash,
    locales,
  }
  return { bundle, serialized: JSON.stringify(bundle) }
}

export function publishedWorldKey(worldId: string): string {
  return `worlds:${worldId}:published`
}
