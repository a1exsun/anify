import type { AdventureMediaTask } from './adventure-media-list.ts';

const PREFIX = '[ANIFY_IMMERSIVE_TURN: ';

export function immersiveTurnInput(action: string): string {
  return `${PREFIX}${JSON.stringify({ action })}]`;
}

export function immersiveTurnAction(input: string): string | null {
  if (!input.startsWith(PREFIX) || !input.endsWith(']')) return null;
  try {
    const value: unknown = JSON.parse(input.slice(PREFIX.length, -1));
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    return Object.keys(record).length === 1 && typeof record.action === 'string' && record.action.trim()
      ? record.action : null;
  } catch { return null; }
}

/** Order by the Engine turn, never completion time: late old renders cannot replace a newer scene. */
export function latestIllustration(tasks: AdventureMediaTask[], completedOnly = false): AdventureMediaTask | undefined {
  return tasks.reduce<AdventureMediaTask | undefined>((latest, task) => {
    if (!task.illustration || (completedOnly && task.status !== 'completed')) return latest;
    return !latest || task.illustration.turn_number > latest.illustration!.turn_number ? task : latest;
  }, undefined);
}
