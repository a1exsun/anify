import { checkWorld, type WorldSource } from '@anify/module-contract/check'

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
