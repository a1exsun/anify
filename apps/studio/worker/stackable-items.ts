import type { WorldSource } from '@anify/module-contract/check'
import { ContentValidationError } from './content-contract.ts'

/** Item IDs remain locked even if an item is deleted and later recreated. */
export function validateStackableItems(
  source: WorldSource,
  lockedIds: ReadonlySet<string>
): void {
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
    }
  }
  if (issues.length) throw new ContentValidationError(issues)
}
