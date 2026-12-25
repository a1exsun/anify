const WORLD_PERSISTED_STORAGE_KEYS = [
  'anify-active-character',
  'anify-equipped-outfit',
  'anify-active-scene',
] as const;

const ADVENTURE_SESSION_PREFIXES = [
  'anify.adventure-run:',
  'anify.adventure-run-failure:',
] as const;

export function clearPersistedWorldState(storage: Storage | null): void {
  if (!storage) {
    return;
  }

  for (const key of WORLD_PERSISTED_STORAGE_KEYS) {
    storage.removeItem(key);
  }
}

export function clearAdventureSessionCache(storage: Storage | null): void {
  if (!storage) {
    return;
  }

  const keysToRemove: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key && ADVENTURE_SESSION_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      keysToRemove.push(key);
    }
  }

  for (const key of keysToRemove) {
    storage.removeItem(key);
  }
}
