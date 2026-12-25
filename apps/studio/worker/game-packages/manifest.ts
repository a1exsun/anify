import { z } from 'zod'

export class GamePackageError extends Error {
  readonly issues: string[]

  constructor(issues: string[]) {
    super('Game package validation failed')
    this.name = 'GamePackageError'
    this.issues = issues
  }
}

// Leading zeros are refused so that 1.1.0 and 1.01.0 cannot name one version.
const SEGMENT = '(0|[1-9][0-9]{0,5})'

// The published contract is shared/game-package-manifest.v1.schema.json; a test
// keeps that file equal to this definition.
export const gameManifestV1 = z.strictObject({
  schemaVersion: z.literal(1),
  id: z.string().regex(/^[a-z][a-z0-9-]{0,47}$/),
  version: z.string().regex(new RegExp(`^${SEGMENT}\\.${SEGMENT}\\.${SEGMENT}$`)),
  // Printable text without outer spaces, control characters or bidi overrides.
  title: z
    .string()
    .max(80)
    .regex(
      // eslint-disable-next-line no-control-regex
      /^(?!\s)[^\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]+(?<!\s)$/
    ),
  entry: z.literal('index.html'),
})

export type GameManifest = z.infer<typeof gameManifestV1>

export function parseGameManifest(text: string): GameManifest {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new GamePackageError(['manifest.json: is not valid JSON'])
  }
  const result = gameManifestV1.safeParse(value)
  if (!result.success) {
    throw new GamePackageError(
      result.error.issues.map(
        (issue) =>
          `manifest.json${issue.path.length ? `.${issue.path.join('.')}` : ''}: ${issue.message}`
      )
    )
  }
  return result.data
}
