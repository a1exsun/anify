import type { DraftCharacter } from '@anify/module-contract/character';
import { CHARACTER_LIMITS } from '@anify/module-contract/character-limits';

/** A character as Studio holds it. */
export interface Card {
  version: number;
  character: DraftCharacter;
  portrait: string | null;
  /** The size of the 3D model in bytes. */
  model: number | null;
  /** What still keeps it from being submitted, in words for the AI. */
  issues: string[];
  /** Whether players can already talk to it. */
  trial: boolean;
}

export const PAIRS = ['name', 'title', 'description', 'greeting'] as const;
type Pair = typeof PAIRS[number];
export type Field = 'id' | 'age' | 'adult' | 'persona' | 'face' | 'figure' | `${Pair}.${'zh' | 'en'}`;
/** Only what somebody changed, one language at a time, so that saving it leaves alone what others changed meanwhile. */
export type Changes = Partial<Record<Field, unknown>>;

/** How many characters fit into a field, if it is a text of its own. */
export const limitOf = (field: string) => (CHARACTER_LIMITS as Record<string, number | undefined>)[field.split('.')[0]!];

export function withChanges(character: DraftCharacter, changes: Changes): DraftCharacter {
  const next: Record<string, unknown> = { ...character };
  for (const [path, value] of Object.entries(changes)) {
    const [field, language] = path.split('.') as [string, string?];
    next[field] = language ? { ...next[field] as object, [language]: value } : value;
  }
  // Studio checks it.
  return next as DraftCharacter;
}

const at = (character: DraftCharacter, path: Field): unknown => {
  const [field, language] = path.split('.') as [keyof DraftCharacter, 'zh'?];
  return language ? (character[field] as Record<string, string>)[language] : character[field];
};
/** The value of each field, by which a later change from elsewhere is noticed. */
export const valuesOf = (character: DraftCharacter, fields: string[]): Changes => Object.fromEntries(fields.map((field) => [field, at(character, field as Field)]));

/** The areas come from JSON, and so with their numbers in any order. */
const plain = (value: unknown) => value !== null && typeof value === 'object' ? Object.entries(value).sort().join() : value;
const isSame = (one: unknown, other: unknown) => plain(one) === plain(other);
/** Which of the changes are for fields that hold something new to whoever made them. The same change in both places is not. */
export const clashesOf = (character: DraftCharacter, changes: Changes, ...known: Changes[]): Field[] => (Object.keys(changes) as Field[])
  .filter((field) => ![changes, ...known].some((values) => field in values && isSame(at(character, field), values[field])));

/** Somebody else changed the same fields. Nothing is saved, and the card is as it is now. */
export class ChangedElsewhere extends Error {
  readonly card: Card;
  readonly fields: Field[];
  constructor(card: Card, fields: Field[]) {
    super('changed elsewhere');
    this.card = card;
    this.fields = fields;
  }
}

/** The new files of a card. Without one the old one stays, and null deletes it. */
export interface CardFiles { portrait?: Blob | null; model?: Blob | null }

interface Store {
  read: () => Promise<Card>;
  write: (version: number, character: DraftCharacter, files?: CardFiles) => Promise<Card>;
}

const isStale = (error: unknown) => (error as { payload?: { error?: string } } | null)?.payload?.error === 'stale';

/** Saves on top of the card. When another page was faster, the same changes go once more on top of what that one saved.
 * `known` holds what each of the fields was when somebody began to change it, and what they may have saved since. */
export async function saveChanges({ read, write }: Store, card: Card, changes: Changes, known: Changes[], files?: CardFiles): Promise<Card> {
  const send = (card: Card) => {
    const clashes = clashesOf(card.character, changes, ...known);
    if (clashes.length) throw new ChangedElsewhere(card, clashes);
    return write(card.version, withChanges(card.character, changes), files);
  };
  try {
    return await send(card);
  } catch (error) {
    if (!isStale(error)) throw error;
    return send(await read());
  }
}

const PROBLEMS = ['id', 'age', ...PAIRS, 'persona', 'face'] as const;
export type CardProblem = typeof PROBLEMS[number] | 'portrait' | 'model' | 'email' | 'detail';

/** Studio begins each issue with its field. */
export const fieldOf = (issue: string) => /^[\w.]*/.exec(issue)![0];

/** The issues in the terms of the player, who finds the words under create.character.submit.problem. */
export const cardProblemsOf = (issues: string[]): CardProblem[] => [...new Set(issues.map((issue): CardProblem => {
  if (issue.includes('email address')) return 'email';
  const [field] = fieldOf(issue).split('.');
  return field === 'figure' ? 'portrait' : [...PROBLEMS, 'portrait' as const, 'model' as const].find((name) => name === field) ?? 'detail';
}))];

const MODEL_PROBLEMS = [
  [/^model\.glb: is \d+ bytes/, 'large'],
  [/is not a glTF|without other files|inside model\.glb/, 'file'],
  [/uses the extension/, 'extension'],
  [/triangles;|vertices;|bytes of /, 'heavy'],
  [/images\[|pixels/, 'picture'],
  [/email address/, 'email'],
] as const;
export type ModelProblem = typeof MODEL_PROBLEMS[number][1] | 'damaged';

/** What is wrong with a 3D model, for the words under create.character.model.problem. */
export const modelProblemsOf = (issues: string[]): ModelProblem[] =>
  [...new Set(issues.map((issue): ModelProblem => MODEL_PROBLEMS.find(([pattern]) => pattern.test(issue))?.[1] ?? 'damaged'))];

/** A size as a phone shows it, and never nothing. */
export const megabytes = (bytes: number): string => Math.max(0.1, bytes / 1024 / 1024).toFixed(1);
