import type { DraftCharacter } from '@anify/module-contract/character';

/** A character as Studio holds it. */
export interface Card {
  version: number;
  character: DraftCharacter;
  portrait: string | null;
  /** What still keeps it from being submitted, in words for the AI. */
  issues: string[];
  /** Whether players can already talk to it. */
  trial: boolean;
}

export const PAIRS = ['name', 'title', 'description', 'greeting'] as const;
type Pair = typeof PAIRS[number];
export type Field = 'id' | 'age' | 'persona' | 'face' | 'figure' | `${Pair}.${'zh' | 'en'}`;
/** Only what somebody changed, one language at a time, so that saving it leaves alone what others changed meanwhile. */
export type Changes = Partial<Record<Field, unknown>>;

export function withChanges(character: DraftCharacter, changes: Changes): DraftCharacter {
  const next: Record<string, unknown> = { ...character };
  for (const [path, value] of Object.entries(changes)) {
    const [field, language] = path.split('.') as [string, string?];
    next[field] = language ? { ...next[field] as object, [language]: value } : value;
  }
  // Studio checks it.
  return next as DraftCharacter;
}

interface Store {
  read: () => Promise<Card>;
  /** Without a portrait the old one stays, and null deletes it. */
  write: (version: number, character: DraftCharacter, portrait?: Blob | null) => Promise<Card>;
}

const isStale = (error: unknown) => (error as { payload?: { error?: string } } | null)?.payload?.error === 'stale';

/** Saves on top of the card. When another page was faster, the same changes go once more on top of what that one saved. */
export async function saveChanges({ read, write }: Store, { version, character }: Card, changes: Changes, portrait?: Blob | null): Promise<Card> {
  try {
    return await write(version, withChanges(character, changes), portrait);
  } catch (error) {
    if (!isStale(error)) throw error;
    const newer = await read();
    return write(newer.version, withChanges(newer.character, changes), portrait);
  }
}

const PROBLEMS = ['id', 'age', ...PAIRS, 'persona', 'face'] as const;
export type CardProblem = typeof PROBLEMS[number] | 'portrait' | 'email' | 'detail';

/** Studio begins each issue with its field. */
export const fieldOf = (issue: string) => /^[\w.]*/.exec(issue)![0];

/** The issues in the terms of the player, who finds the words under create.character.submit.problem. */
export const cardProblemsOf = (issues: string[]): CardProblem[] => [...new Set(issues.map((issue): CardProblem => {
  if (issue.includes('email address')) return 'email';
  const [field] = fieldOf(issue).split('.');
  return field === 'figure' ? 'portrait' : [...PROBLEMS, 'portrait' as const].find((name) => name === field) ?? 'detail';
}))];
