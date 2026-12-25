import type { JsonObject } from './types'

type StarterGrant = JsonObject & {
  itemId: string
  quantity: number
}

export type StarterKitRecord = JsonObject & {
  enabled: boolean
  grants: StarterGrant[]
}

type ParsedStarterKit =
  | { kit: StarterKitRecord; error: null }
  | { kit: null; error: string }

function isJsonObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseGrants(value: unknown): StarterGrant[] {
  if (!Array.isArray(value))
    throw new Error('starterKit.grants must be an array.')
  const seen = new Set<string>()
  return value.map((entry, index) => {
    if (!isJsonObject(entry)) {
      throw new Error(`starterKit.grants[${index}] must be an object.`)
    }
    if (typeof entry.itemId !== 'string' || !entry.itemId.trim()) {
      throw new Error(`starterKit.grants[${index}] needs a non-empty itemId.`)
    }
    const itemId = entry.itemId.trim()
    if (seen.has(itemId)) {
      throw new Error(`starterKit contains duplicate itemId "${itemId}".`)
    }
    seen.add(itemId)
    if (
      typeof entry.quantity !== 'number' ||
      !Number.isInteger(entry.quantity) ||
      entry.quantity < 1
    ) {
      throw new Error(
        `starterKit grant "${itemId}" needs a positive integer quantity.`
      )
    }
    return { ...entry, itemId, quantity: entry.quantity }
  })
}

export function parseStarterKit(text: string): ParsedStarterKit {
  try {
    const value = JSON.parse(text) as unknown
    if (!isJsonObject(value)) {
      throw new Error('starterKit must be a JSON object.')
    }
    if (typeof value.enabled !== 'boolean') {
      throw new Error('starterKit.enabled must be a boolean.')
    }
    const grants = parseGrants(value.grants)
    const kit: JsonObject = { ...value, enabled: value.enabled, grants }
    return {
      kit: kit as StarterKitRecord,
      error: null,
    }
  } catch (error) {
    return {
      kit: null,
      error:
        error instanceof Error ? error.message : 'StarterKit JSON is invalid.',
    }
  }
}

export function parseStarterKitPair(
  zhText: string,
  enText: string
): ParsedStarterKit {
  const zh = parseStarterKit(zhText)
  if (!zh.kit) return zh
  const en = parseStarterKit(enText)
  if (!en.kit) return en
  if (JSON.stringify(zh.kit) !== JSON.stringify(en.kit)) {
    return {
      kit: null,
      error:
        'The Chinese and English starter kits must be identical. Fix them in JSON mode.',
    }
  }
  return {
    kit: zh.kit,
    error: null,
  }
}

export function normalizeStarterQuantity(input: string): number {
  const value = Number(input)
  return Number.isFinite(value) ? Math.max(1, Math.trunc(value)) : 1
}

export function addStarterGrant(kit: StarterKitRecord): StarterKitRecord {
  const usedIds = new Set(kit.grants.map((grant) => grant.itemId))
  let itemId = 'item-id'
  let suffix = 2
  while (usedIds.has(itemId)) {
    itemId = `item-id-${suffix}`
    suffix += 1
  }
  return { ...kit, grants: [...kit.grants, { itemId, quantity: 1 }] }
}

export function updateStarterGrant(
  kit: StarterKitRecord,
  index: number,
  patch: { itemId?: string; quantity?: number }
): StarterKitRecord {
  const nextItemId =
    typeof patch.itemId === 'string' ? patch.itemId.trim() : undefined
  if (
    nextItemId &&
    kit.grants.some(
      (grant, candidateIndex) =>
        candidateIndex !== index && grant.itemId === nextItemId
    )
  ) {
    throw new Error(`Starter item "${nextItemId}" already exists.`)
  }
  return {
    ...kit,
    grants: kit.grants.map((grant, candidateIndex) =>
      candidateIndex === index
        ? {
            ...grant,
            ...(patch.itemId === undefined ? {} : { itemId: nextItemId ?? '' }),
            ...(patch.quantity === undefined
              ? {}
              : { quantity: patch.quantity }),
          }
        : grant
    ),
  }
}

export function deleteStarterGrant(
  kit: StarterKitRecord,
  index: number
): StarterKitRecord {
  return {
    ...kit,
    grants: kit.grants.filter((_, candidateIndex) => candidateIndex !== index),
  }
}
