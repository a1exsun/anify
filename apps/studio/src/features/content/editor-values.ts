import type { JsonObject, JsonValue } from './types'

export function isJsonObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function parseStringArray(
  value: JsonValue | undefined,
  path: string
): string[] {
  if (
    !Array.isArray(value) ||
    value.some((entry) => typeof entry !== 'string')
  ) {
    throw new Error(`${path} must be a string array.`)
  }
  return value as string[]
}

export function nextId(used: string[], prefix: string): string {
  const ids = new Set(used)
  if (!ids.has(prefix)) return prefix
  let suffix = 2
  while (ids.has(`${prefix}-${suffix}`)) suffix += 1
  return `${prefix}-${suffix}`
}
