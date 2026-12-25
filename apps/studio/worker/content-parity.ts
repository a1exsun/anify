import { DIMENSION_SPECS, type RecordSpec } from '../shared/content-localization.ts'
import type { JsonValue, WorldLocaleSource } from './content-contract.ts'

function sharedValue(value: JsonValue, spec?: RecordSpec): JsonValue {
  if (Array.isArray(value)) return value.map(entry => sharedValue(entry, spec))
  if (value === null || typeof value !== 'object') return value
  const translated = new Set([
    ...(spec?.fields?.map(field => field.key) ?? []),
    ...(spec?.stringArrays ?? []),
  ])
  return Object.fromEntries(Object.keys(value).sort()
    .filter(key => !translated.has(key))
    .map(key => [key, sharedValue(value[key], spec?.arrays?.[key] ?? spec?.objects?.[key])]))
}

function firstDifference(left: JsonValue, right: JsonValue, path: string): string | null {
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) return `${path}.length`
    for (let i = 0; i < left.length; i++) {
      const found = firstDifference(left[i], right[i], `${path}[${i}]`)
      if (found) return found
    }
    return null
  }
  if (left && right && typeof left === 'object' && typeof right === 'object' && !Array.isArray(left) && !Array.isArray(right)) {
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
      if (!(key in left) || !(key in right)) return `${path}.${key}`
      const found = firstDifference(left[key], right[key], `${path}.${key}`)
      if (found) return found
    }
    return null
  }
  return left === right ? null : path
}

export function sharedLocaleIssues(zh: WorldLocaleSource, en: WorldLocaleSource): string[] {
  const issues: string[] = []
  for (const [dimension, spec] of Object.entries(DIMENSION_SPECS)) {
    const key = dimension.replace('metadata:', '')
    const left = dimension.startsWith('metadata:') ? zh.metadata[key] : zh[key as 'campaigns' | 'sceneCatalog']
    const right = dimension.startsWith('metadata:') ? en.metadata[key] : en[key as 'campaigns' | 'sceneCatalog']
    if (left === undefined || right === undefined) continue // Structural validation reports missing dimensions.
    const normalized = (value: JsonValue) => dimension === 'metadata:scenes' && value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(id => [id, sharedValue(value[id], spec)]))
      : sharedValue(value, spec)
    const difference = firstDifference(normalized(left), normalized(right), dimension)
    if (difference) issues.push(`${difference} shared field must match across locales; only declared localized text may differ`)
  }
  return issues
}
