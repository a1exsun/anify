import assert from 'node:assert/strict';
import { test } from 'node:test';

import { memoryStorage } from './memoryStorage.ts';

const stored = memoryStorage();
Object.assign(globalThis, { window: { localStorage: stored } });
const { useSettingsStore } = await import('../src/stores/settingsStore.ts');
const saved = () => JSON.parse(stored.getItem('anify-settings')!).state.debugMode;

test('debug mode starts off, is kept on this device and goes off with a reset of the settings', async () => {
  assert.equal(useSettingsStore.getState().debugMode, false);
  useSettingsStore.getState().setDebugMode(true);
  assert.equal(saved(), true);

  useSettingsStore.setState({ debugMode: false });
  stored.setItem('anify-settings', JSON.stringify({ state: { debugMode: true }, version: 0 }));
  await useSettingsStore.persist.rehydrate();
  assert.equal(useSettingsStore.getState().debugMode, true);

  useSettingsStore.getState().resetSettings();
  assert.equal(saved(), false);
});
