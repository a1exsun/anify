import type { WorldSourceSnapshot } from '../../../worker/content-contract'
import { contentReferenceIssues } from '../../../worker/content-references'
import { issuePlace } from './issue-text'

/** The places of `source` that name an entry which `remaining` no longer has. */
export function lostReferences(
  source: WorldSourceSnapshot,
  remaining: WorldSourceSnapshot
): string[] {
  const known = new Set(contentReferenceIssues(source, true))
  const places = contentReferenceIssues(remaining, true)
    .filter(
      (issue) => !known.has(issue) && issue.includes(' references unknown ID ')
    )
    .map(issuePlace)
  // The same place is found in both languages.
  return [...new Set(places)]
}
