// Says in words where a value differs from its format.
import type { z } from 'zod';

export const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Names an entry by its ID, in quotes because an ID of digits would otherwise look like a position. */
export function join(path: string, key: PropertyKey, value?: unknown): string {
  if (typeof key !== 'number') return path ? `${path}.${String(key)}` : String(key);
  return `${path}[${isRecord(value) && typeof value.id === 'string' && value.id.trim() ? JSON.stringify(value.id) : key}]`;
}

/** Enough to repair a file. Two million sentences would take the memory of a Worker. */
export const MAX_ISSUES = 100;

export function explain(issues: z.core.$ZodIssue[], input: unknown, format: 'world' | 'room' | 'character' | 'glTF'): string[] {
  return issues.slice(0, MAX_ISSUES).flatMap((issue) => {
    let [path, value] = ['', input];
    for (const key of issue.path) {
      value = (value as Record<PropertyKey, unknown> | undefined)?.[key];
      path = join(path, key, value);
    }
    if (issue.code === 'unrecognized_keys') return issue.keys.map((key) => `${join(path, key)} is not part of the ${format} format`);
    return value === undefined ? `${path || 'source'} is required` : `${path || 'source'}: ${issue.message}`;
  });
}
