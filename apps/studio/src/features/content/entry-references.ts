import { referenceIssues, type WorldSource } from '@anify/module-contract/check'
import { issuePlace } from './issue-text'

/** The places of `source` that name an entry which `remaining` no longer has. */
export function lostReferences(
  source: WorldSource,
  remaining: WorldSource
): string[] {
  const known = new Set(referenceIssues(source))
  const places = referenceIssues(remaining)
    .filter(
      (issue) => !known.has(issue) && issue.includes(' references unknown ID ')
    )
    .map(issuePlace)
  // The same place is found in both languages.
  return [...new Set(places)]
}
