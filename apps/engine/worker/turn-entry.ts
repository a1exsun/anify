import type { CanonicalSaveRecord } from './canonical-save.ts';

const TURN_ENTRY_SCHEMA_VERSION = 'anify-turn-entry-v1' as const;

interface TurnEntryValidation {
  schema: typeof TURN_ENTRY_SCHEMA_VERSION;
  valid: boolean;
  errors: string[];
}

export type StoredTurnEntry = Record<string, unknown> & {
  timestamp: string;
  _validation: TurnEntryValidation;
};

const ROOT_FIELDS = new Set([
  'schema_version', 'turn', 'timestamp', 'narration', 'options', 'player_action',
  'check', 'character_reaction', 'consequence',
]);
const PLAYER_ACTION_FIELDS = new Set(['text', 'custom', 'choice', 'intent']);
const CHECK_FIELDS = new Set([
  'check_id', 'timestamp', 'actor', 'action', 'ability', 'stakes', 'secret', 'dc',
  'modifier', 'advantage', 'rolls', 'kept_roll', 'total', 'margin', 'outcome',
]);
const ADVANTAGE = new Set(['normal', 'advantage', 'disadvantage']);
const OUTCOMES = new Set(['critical_success', 'success', 'failure', 'critical_failure']);

export function openingTurnEntry(
  save: CanonicalSaveRecord,
  narrative: string,
  choices: string[],
): Record<string, unknown> {
  return {
    schema_version: TURN_ENTRY_SCHEMA_VERSION,
    turn: nextTurnNumber(save),
    narration: narrative,
    options: choices,
    player_action: { text: 'Adventure opening', custom: true, intent: 'opening' },
    character_reaction: 'The party enters the opening scene.',
    consequence: 'The opening scene establishes the party\'s first decision.',
  };
}

export function normalTurnEntry(
  save: CanonicalSaveRecord,
  context: {
    action: string;
    action_kind: string;
    outcome: string;
    check: Record<string, unknown>;
  },
  narrative: string,
  choices: string[],
): Record<string, unknown> {
  const previousChoices = Array.isArray(save.game.adventure?.choices)
    ? save.game.adventure.choices
    : [];
  const selectedChoiceIndex = previousChoices.findIndex((choice) => choice === context.action);
  const check = context.check;
  return {
    schema_version: TURN_ENTRY_SCHEMA_VERSION,
    turn: nextTurnNumber(save),
    narration: narrative,
    options: choices,
    player_action: selectedChoiceIndex >= 0
      ? { text: context.action, custom: false, choice: selectedChoiceIndex + 1, intent: context.action_kind }
      : { text: context.action, custom: true, intent: context.action_kind },
    check: {
      check_id: check.check_id,
      timestamp: check.timestamp,
      actor: check.actor,
      action: check.action,
      ability: check.ability,
      stakes: check.stakes,
      secret: check.secret,
      dc: check.dc,
      modifier: check.modifier,
      advantage: check.advantage,
      rolls: check.rolls,
      kept_roll: check.kept_roll,
      total: check.total,
      margin: check.margin,
      outcome: check.outcome,
    },
    character_reaction: 'Party reactions are included in the committed narration.',
    consequence: `The ${context.action_kind} check resulted in ${context.outcome}.`,
  };
}

function nextTurnNumber(
  save: CanonicalSaveRecord,
): number {
  const latestTurn = save.turn_log.at(-1)?.turn;
  return Number.isInteger(latestTurn) && Number(latestTurn) > 0
    ? Number(latestTurn) + 1
    : 1;
}

export function normalizeAndValidateTurnEntry(value: unknown): StoredTurnEntry {
  const entry = typeof value === 'string' ? { text: value } : objectValue(value);
  delete entry._validation;
  if (typeof entry.timestamp !== 'string' || entry.timestamp.length === 0) {
    entry.timestamp = new Date().toISOString();
  }
  const validation = validateTurnEntry(entry);
  return { ...entry, timestamp: String(entry.timestamp), _validation: validation };
}

function validateTurnEntry(entry: Record<string, unknown>): TurnEntryValidation {
  const errors: string[] = [];
  rejectExtraFields(entry, ROOT_FIELDS, '', errors);
  expect(entry.schema_version === TURN_ENTRY_SCHEMA_VERSION, 'schema_version must be anify-turn-entry-v1', errors);
  expect(Number.isInteger(entry.turn) && Number(entry.turn) > 0, 'turn must be a positive integer', errors);
  expect(isDateTime(entry.timestamp), 'timestamp must be an ISO date-time string', errors);
  expect(isNonEmptyString(entry.narration), 'narration must be a non-empty string', errors);
  expect(
    Array.isArray(entry.options)
      && (entry.options.length === 0 || entry.options.length === 3)
      && entry.options.every(isNonEmptyString),
    'options must contain either 0 or exactly 3 non-empty strings',
    errors,
  );
  validatePlayerAction(entry.player_action, errors);
  if (entry.check !== undefined) validateCheck(entry.check, errors);
  expect(isNonEmptyString(entry.character_reaction), 'character_reaction must be a non-empty string', errors);
  expect(isNonEmptyString(entry.consequence), 'consequence must be a non-empty string', errors);
  return { schema: TURN_ENTRY_SCHEMA_VERSION, valid: errors.length === 0, errors };
}

function validatePlayerAction(value: unknown, errors: string[]): void {
  const action = objectValue(value);
  rejectExtraFields(action, PLAYER_ACTION_FIELDS, 'player_action.', errors);
  expect(isNonEmptyString(action.text), 'player_action.text must be a non-empty string', errors);
  expect(typeof action.custom === 'boolean', 'player_action.custom must be a boolean', errors);
  if (action.choice !== undefined) {
    expect([1, 2, 3].includes(Number(action.choice)) && Number.isInteger(action.choice), 'player_action.choice must be 1, 2, or 3', errors);
  }
  if (action.intent !== undefined) expect(typeof action.intent === 'string', 'player_action.intent must be a string', errors);
  if (action.custom === true) expect(action.choice === undefined, 'custom player actions must not include choice', errors);
  if (action.custom === false) expect(action.choice !== undefined, 'numbered player actions must include choice', errors);
}

function validateCheck(value: unknown, errors: string[]): void {
  const check = objectValue(value);
  rejectExtraFields(check, CHECK_FIELDS, 'check.', errors);
  for (const field of ['check_id', 'actor', 'action', 'ability', 'stakes'] as const) {
    expect(isNonEmptyString(check[field]), `check.${field} must be a non-empty string`, errors);
  }
  expect(isDateTime(check.timestamp), 'check.timestamp must be an ISO date-time string', errors);
  expect(typeof check.secret === 'boolean', 'check.secret must be a boolean', errors);
  for (const field of ['dc', 'modifier', 'kept_roll', 'total', 'margin'] as const) {
    expect(Number.isInteger(check[field]), `check.${field} must be an integer`, errors);
  }
  expect(ADVANTAGE.has(String(check.advantage)), 'check.advantage is invalid', errors);
  expect(Array.isArray(check.rolls) && check.rolls.length > 0 && check.rolls.every(Number.isInteger), 'check.rolls must contain integers', errors);
  expect(OUTCOMES.has(String(check.outcome)), 'check.outcome is invalid', errors);
}

function rejectExtraFields(
  value: Record<string, unknown>, allowed: Set<string>, prefix: string, errors: string[],
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${prefix}${key} is not allowed`);
  }
}

function objectValue(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {};
}

function expect(condition: boolean, message: string, errors: string[]): void {
  if (!condition) errors.push(message);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isDateTime(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value));
}
