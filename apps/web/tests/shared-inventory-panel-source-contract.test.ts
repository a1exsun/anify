import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function read(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

const inventoryPanelSource = read('../src/components/panels/InventoryPanel.tsx');
const inventoryTabSource = read('../src/components/me/InventoryTab.tsx');
const meTabsSource = read('../src/components/me/MeTabs.tsx');


test('InventoryPanel exposes the four shared inventory sub-tabs, defaults to equipment, and passes activeTab through', () => {
  assert.match(
    meTabsSource,
    /export type InventorySubTabId = 'equipment' \| 'consumable' \| 'material' \| 'other';/,
  );

  const subTabsBlock = inventoryPanelSource.match(
    /const subTabs: \{ id: InventorySubTabId; label: string; icon: string \}\[\] = \[(?<tabs>[\s\S]*?)\];/,
  );

  assert.ok(subTabsBlock?.groups?.tabs, 'Expected InventoryPanel subTabs array');

  const tabIds = Array.from(subTabsBlock.groups.tabs.matchAll(/id: '([^']+)'/g), (match) => match[1]);
  assert.deepEqual(tabIds, ['equipment', 'consumable', 'material', 'other']);

  const labelKeys = Array.from(
    subTabsBlock.groups.tabs.matchAll(/label: t\('([^']+)'\)/g),
    (match) => match[1],
  );
  assert.deepEqual(labelKeys, [
    'panel.inventory.tabs.equipment',
    'panel.inventory.tabs.consumable',
    'panel.inventory.tabs.material',
    'panel.inventory.tabs.other',
  ]);

  assert.match(inventoryPanelSource, /useState<InventorySubTabId>\('equipment'\)/);
  assert.match(inventoryPanelSource, /onClick=\{\(\) => setActiveTab\(tab\.id\)\}/);
  assert.match(inventoryPanelSource, /<InventoryTab subTab=\{activeTab\} \/>/);
});

test('InventoryTab keeps InventorySubTabId, entry mapping, and save filtering aligned for shared inventory tabs', () => {
  assert.match(inventoryTabSource, /subTab: InventorySubTabId;/);
  assert.match(
    inventoryTabSource,
    /function getSubTabForEntry\(entry: SaveInventoryEntry\): InventorySubTabId \{\s*if \(entry\.kind === 'equipment'\) return 'equipment';\s*if \(entry\.kind === 'consumable'\) return 'consumable';\s*if \(entry\.kind === 'material'\) return 'material';\s*return 'other';\s*\}/s,
  );
  assert.match(inventoryTabSource, /const inventory = save\?\.inventory \?\? \[\];/);
  assert.match(
    inventoryTabSource,
    /const items = useMemo\(\(\) => \{\s*return inventory\s*\.filter\(\(entry\) => getSubTabForEntry\(entry\) === subTab\)\s*\.sort\(/s,
  );
});
