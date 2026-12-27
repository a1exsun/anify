import type { WorldSource } from '@anify/module-contract/check'
import { ContentValidationError } from './content-contract.ts'

const itemsOf = (source: WorldSource, locale: 'zh' | 'en') =>
  source.locales[locale].metadata.items as { id: string; stackable?: unknown }[]

/** An item that is stackable in the last draft stays so. One that is gone from it frees its ID. */
export function validateStackableItems(source: WorldSource, last: WorldSource): void {
  const issues = (['zh', 'en'] as const).flatMap((locale) => {
    const locked = new Set(itemsOf(last, locale).filter(({ stackable }) => stackable === true).map(({ id }) => id))
    return itemsOf(source, locale)
      .filter(({ id, stackable }) => locked.has(id) && stackable !== true)
      .map(({ id }) => `${locale}.items.${id}: 可叠放不能直接关掉，请先删除这件道具并保存。Stackable cannot be turned off. Delete the item and save first.`)
  })
  if (issues.length) throw new ContentValidationError(issues)
}
