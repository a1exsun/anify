import { sidebarData } from '@/components/layout/data/sidebar-data'

const SECTIONS = new Map(
  sidebarData.navGroups
    .flatMap((group) => group.items)
    .flatMap((item) => item.items ?? [item])
    .map(({ url, title }) => [
      String(url).replace(/^.*dimension=(metadata:)?/, ''),
      title,
    ])
)

/** The name that the menu gives a section. */
export const sectionTitle = (key: string) => SECTIONS.get(key) ?? key

const ADVICE: [RegExp, string][] = [
  [/^references unknown ID (.+)$/, 'choose an existing ID instead of "$1"'],
  [/^requires a reference ID$/, 'choose an ID'],
  [/^is required$/, 'fill this in'],
  [/^requires both Chinese and English$/, 'fill in both Chinese and English'],
  [
    /^must be the same in both languages$/,
    'use the same value in Chinese and English',
  ],
]

const ISSUE =
  /^(?:locales\.(zh|en)\.)?(?:metadata\.)?(\w+)((?:\.[^\s.[\]:]+|\[[^\]]+\])*):? (.+)$/

function fieldName(key: string): string {
  const words = key
    .replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)
    .replace(/\bid(s?)\b/g, 'ID$1')
  return words[0].toUpperCase() + words.slice(1)
}

/** Turns the path of one content check into section, entry and field. */
export function issuePlace(line: string): string {
  const [, , section, path] = ISSUE.exec(line) ?? []
  if (!SECTIONS.has(section)) return line
  const parts = [sectionTitle(section)]
  // An entry is a quoted ID, or a position in brackets.
  for (const [, key, entry] of path.matchAll(/\.([^.[]+)|\[([^\]]+)\]/g)) {
    if (key) parts.push(fieldName(key))
    else parts.push(entry.startsWith('"') ? entry : `#${Number(entry) + 1}`)
  }
  return parts.join(' › ')
}

/** The place of one content check, followed by what to do. */
function readableLine(line: string): string {
  const [, locale, section, , problem] = ISSUE.exec(line) ?? []
  if (!SECTIONS.has(section)) return line
  const language = { zh: ' (Chinese)', en: ' (English)' }[locale] ?? ''
  const advice = ADVICE.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement),
    problem
  )
  return `${issuePlace(line)}${language}: ${advice}`
}

/** The author stands beside the languages, and its field is in the section of the world. */
export const issueText = (message: string) =>
  message
    .split('\n')
    .map((line) => readableLine(line.replace(/^author\b/, 'world.author')))
    .join('\n')
