import { DIMENSION_SPECS, type RecordSpec } from './content-localization.ts'
import type { JsonObject, JsonValue, WorldSourceSnapshot } from '../worker/content-contract.ts'

type BilingualValidationIssue = {
  path: string
  message: string
}

function isObject(value: JsonValue | undefined): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function text(record: JsonObject, key: string): string {
  return typeof record[key] === 'string' ? record[key].trim() : ''
}

function recordLabel(record: JsonObject, fallback: string): string {
  const id = typeof record.id === 'string' ? record.id.trim() : ''
  return id || fallback
}

function validateRecord(
  zh: JsonObject,
  en: JsonObject,
  spec: RecordSpec,
  path: string,
  issues: BilingualValidationIssue[]
) {
  for (const field of spec.fields ?? []) {
    const zhValue = text(zh, field.key)
    const enValue = text(en, field.key)
    if ((field.required || zhValue || enValue) && (!zhValue || !enValue)) {
      issues.push({
        path: `${path}.${field.key}`,
        message: `${path}.${field.key} requires both Chinese and English.`,
      })
    }
  }

  for (const [key, nestedSpec] of Object.entries(spec.arrays ?? {})) {
    const zhEntries = Array.isArray(zh[key]) ? zh[key] : []
    const enEntries = Array.isArray(en[key]) ? en[key] : []
    const count = Math.max(zhEntries.length, enEntries.length)
    for (let index = 0; index < count; index += 1) {
      const zhEntry = zhEntries[index]
      const enEntry = enEntries[index]
      const nestedPath = `${path}.${key}[${index}]`
      if (!isObject(zhEntry) || !isObject(enEntry)) {
        issues.push({
          path: nestedPath,
          message: `${nestedPath} must exist in both languages.`,
        })
        continue
      }
      validateRecord(
        zhEntry,
        enEntry,
        nestedSpec,
        `${path}.${key}[${recordLabel(zhEntry, String(index))}]`,
        issues
      )
    }
  }

  for (const [key, nestedSpec] of Object.entries(spec.objects ?? {})) {
    const zhEntry = zh[key]
    const enEntry = en[key]
    const nestedPath = `${path}.${key}`
    if (zhEntry === undefined && enEntry === undefined) continue
    if (!isObject(zhEntry) || !isObject(enEntry)) {
      issues.push({
        path: nestedPath,
        message: `${nestedPath} must exist in both languages.`,
      })
      continue
    }
    validateRecord(zhEntry, enEntry, nestedSpec, nestedPath, issues)
  }

  for (const key of spec.stringArrays ?? []) {
    const zhEntries = Array.isArray(zh[key]) ? zh[key] : []
    const enEntries = Array.isArray(en[key]) ? en[key] : []
    const count = Math.max(zhEntries.length, enEntries.length)
    for (let index = 0; index < count; index += 1) {
      const zhEntry = zhEntries[index]
      const enEntry = enEntries[index]
      const zhValue = typeof zhEntry === 'string' ? zhEntry.trim() : ''
      const enValue = typeof enEntry === 'string' ? enEntry.trim() : ''
      if (!zhValue || !enValue) {
        const itemPath = `${path}.${key}[${index}]`
        issues.push({
          path: itemPath,
          message: `${itemPath} requires both Chinese and English.`,
        })
      }
    }
  }
}

function dimensionValues(source: WorldSourceSnapshot, dimensionId: string) {
  if (dimensionId.startsWith('metadata:')) {
    const key = dimensionId.slice('metadata:'.length)
    return {
      zh: source.locales.zh.metadata[key],
      en: source.locales.en.metadata[key],
    }
  }
  if (dimensionId === 'campaigns' || dimensionId === 'sceneCatalog') {
    return {
      zh: source.locales.zh[dimensionId],
      en: source.locales.en[dimensionId],
    }
  }
  return null
}

export function validateBilingualDimension(
  source: WorldSourceSnapshot,
  dimensionId: string
): BilingualValidationIssue[] {
  const spec = DIMENSION_SPECS[dimensionId]
  const values = dimensionValues(source, dimensionId)
  if (!spec || !values) return []

  const issues: BilingualValidationIssue[] = []
  if (dimensionId === 'metadata:scenes') {
    const zhScenes = isObject(values.zh) ? values.zh : {}
    const enScenes = isObject(values.en) ? values.en : {}
    for (const id of new Set([...Object.keys(zhScenes), ...Object.keys(enScenes)])) {
      const zh = zhScenes[id]
      const en = enScenes[id]
      const path = `${dimensionId}[${id}]`
      if (!isObject(zh) || !isObject(en)) {
        issues.push({ path, message: `${path} must exist in both languages.` })
      } else {
        validateRecord(zh, en, spec, path, issues)
      }
    }
    return issues
  }
  if (isObject(values.zh) && isObject(values.en)) {
    validateRecord(values.zh, values.en, spec, dimensionId, issues)
    return issues
  }

  const zhRecords = Array.isArray(values.zh) ? values.zh : []
  const enRecords = Array.isArray(values.en) ? values.en : []
  const count = Math.max(zhRecords.length, enRecords.length)
  for (let index = 0; index < count; index += 1) {
    const zhRecord = zhRecords[index]
    const enRecord = enRecords[index]
    const path = `${dimensionId}[${index}]`
    if (!isObject(zhRecord) || !isObject(enRecord)) {
      issues.push({
        path,
        message: `${path} must exist in both languages.`,
      })
      continue
    }
    validateRecord(
      zhRecord,
      enRecord,
      spec,
      `${dimensionId}[${recordLabel(zhRecord, String(index))}]`,
      issues
    )
  }
  return issues
}

export function validateAllBilingualDimensions(
  source: WorldSourceSnapshot
): BilingualValidationIssue[] {
  return Object.keys(DIMENSION_SPECS).flatMap((dimensionId) =>
    validateBilingualDimension(source, dimensionId)
  )
}
