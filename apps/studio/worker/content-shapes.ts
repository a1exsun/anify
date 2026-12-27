import { draftLocale } from '@anify/module-contract'
import type { WorldSourceSnapshot } from './content-contract.ts'

// Validate supplied fields without coercion, defaults, stripping, or changing drafts.
export function contentShapeIssues(source: WorldSourceSnapshot): string[] {
  return (['zh', 'en'] as const).flatMap((locale) =>
    (draftLocale.safeParse(source.locales[locale]).error?.issues ?? [])
      .filter((issue) => issue.code !== 'unrecognized_keys')
      .map((issue) => `locales.${locale}.${issue.path.join('.').replace(/^(\w+\.\w+|campaigns)\.(\d+)/, '$1[$2]')}: ${issue.message}`)
  )
}
