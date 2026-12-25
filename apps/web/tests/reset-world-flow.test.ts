import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import {
  clearIntroCompleted,
  isIntroCompleted,
  isResetWorldOnboardingPending,
  markIntroCompleted,
  markResetWorldOnboardingPending,
  clearResetWorldOnboarding,
} from '../src/lib/resetWorldFlow.ts';

type MockSessionStorage = Storage & {
  data: Map<string, string>;
};

const originalWindow = globalThis.window;

function createMockWindow(): MockSessionStorage {
  const map = new Map<string, string>();

  const storage = {
    data: map,
    getItem(key: string): string | null {
      return map.has(key) ? map.get(key) ?? null : null;
    },
    setItem(key: string, value: string): void {
      map.set(key, String(value));
    },
    removeItem(key: string): void {
      map.delete(key);
    },
    clear(): void {
      map.clear();
    },
    key(index: number): string | null {
      return Array.from(map.keys())[index] ?? null;
    },
    get length(): number {
      return map.size;
    },
  } as MockSessionStorage;

  (globalThis as { window?: Window }).window = {
    localStorage: storage,
    sessionStorage: storage,
  } as unknown as Window;

  return storage;
}

beforeEach(() => {
  clearResetWorldOnboarding();
  createMockWindow();
});

afterEach(() => {
  if (typeof originalWindow === 'undefined') {
    delete (globalThis as { window?: Window }).window;
  } else {
    (globalThis as { window?: Window }).window = originalWindow as Window;
  }
});

test('reset-world onboarding uses one pending marker', () => {
  markResetWorldOnboardingPending();
  assert.equal(isResetWorldOnboardingPending(), true);
});

test('clearResetWorldOnboarding removes the pending marker', () => {
  markResetWorldOnboardingPending();
  clearResetWorldOnboarding();
  assert.equal(isResetWorldOnboardingPending(), false);
});

test('intro completion is isolated by authenticated uid', () => {
  markIntroCompleted('user-1');

  assert.equal(isIntroCompleted('user-1'), true);
  assert.equal(isIntroCompleted('user-2'), false);
});

test('clearing intro completion only affects the requested uid', () => {
  markIntroCompleted('user-1');
  markIntroCompleted('user-2');

  clearIntroCompleted('user-1');

  assert.equal(isIntroCompleted('user-1'), false);
  assert.equal(isIntroCompleted('user-2'), true);
});
