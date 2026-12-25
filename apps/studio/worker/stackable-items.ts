import {
  ContentValidationError,
  type WorldSourceSnapshot,
} from './content-contract.ts'

/** Item IDs remain locked even if an item is deleted and later recreated. */
export function validateStackableItems(
  source: WorldSourceSnapshot,
  lockedIds: ReadonlySet<string>
): string[] {
  const stackableIds = new Set<string>()
  const issues: string[] = []
  for (const locale of ['zh', 'en'] as const) {
    for (const item of source.locales[locale].metadata.items as {
      id: string
      stackable?: unknown
    }[]) {
      if (lockedIds.has(item.id) && item.stackable !== true) {
        issues.push(
          `${locale}.items.${item.id}: Stackable cannot be disabled once enabled.`
        )
      }
      if (item.stackable === true) stackableIds.add(item.id)
    }
  }
  // A bilingual record cannot enable stacking in only one locale.
  for (const locale of ['zh', 'en'] as const) {
    for (const item of source.locales[locale].metadata.items as {
      id: string
      stackable?: unknown
    }[]) {
      if (stackableIds.has(item.id) && item.stackable !== true) {
        issues.push(
          `${locale}.items.${item.id}: Stackable must match in both languages.`
        )
      }
    }
  }
  if (issues.length) throw new ContentValidationError(issues)
  return [...stackableIds]
}
