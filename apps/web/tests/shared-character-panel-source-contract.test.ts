import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function read(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

const characterPanelSource = read('../src/components/panels/CharacterPanel.tsx');
const characterTabSource = read('../src/components/me/CharacterTab.tsx');
const gameDataSource = read('../src/contexts/GameDataContext.tsx');
const equipmentTabSource = read('../src/components/me/EquipmentTab.tsx');
const useEquipmentSource = read('../src/hooks/useEquipment.ts');
const meTabsSource = read('../src/components/me/MeTabs.tsx');


test('Character stats use the canonical Engine projection and initialized profile name without UI formulas', () => {
  assert.match(gameDataSource, /const characterName = record\?\.profile\.name\.trim\(\);/);
  assert.match(gameDataSource, /atk: computedStats\.attack/);
  assert.match(gameDataSource, /def: computedStats\.defense/);
  assert.match(gameDataSource, /spd: computedStats\.speed/);
  assert.doesNotMatch(gameDataSource, /playerStats\.level \* [345]/);
  assert.doesNotMatch(gameDataSource, /user\?\.displayName|defaultCharacter\?\.name/);
  assert.match(characterTabSource, /t\('status\.sp'\)/);
  assert.doesNotMatch(characterTabSource, /\bmag\b/);
  assert.doesNotMatch(equipmentTabSource, /await mutate\(\)/);
  assert.doesNotMatch(useEquipmentSource, /starterKit|getEquipmentByType|getEquipmentByRarity/);
});

test('CharacterPanel exposes the three shared character sub-tabs and stays aligned with CharacterSubTabId', () => {
  assert.match(
    meTabsSource,
    /export type CharacterSubTabId = 'stats' \| 'equipment' \| 'grimoire';/,
  );

  const subTabsBlock = characterPanelSource.match(
    /const subTabs: \{ id: CharacterSubTabId; label: string; icon: string \}\[\] = \[(?<tabs>[\s\S]*?)\];/,
  );

  assert.ok(subTabsBlock?.groups?.tabs, 'Expected CharacterPanel subTabs array');

  const tabIds = Array.from(subTabsBlock.groups.tabs.matchAll(/id: '([^']+)'/g), (match) => match[1]);
  assert.deepEqual(tabIds, ['stats', 'equipment', 'grimoire']);

  const labelKeys = Array.from(
    subTabsBlock.groups.tabs.matchAll(/label: t\('([^']+)'\)/g),
    (match) => match[1],
  );
  assert.deepEqual(labelKeys, [
    'panel.character.tabs.stats',
    'panel.character.tabs.equipment',
    'panel.character.tabs.grimoire',
  ]);
});

test('CharacterPanel defaults to equipment and maps each sub-tab to the expected content component', () => {
  assert.match(characterPanelSource, /useState<CharacterSubTabId>\('equipment'\)/);
  assert.match(
    characterPanelSource,
    /switch \(activeTab\) \{\s*case 'stats':\s*return <CharacterTab \/>;\s*case 'equipment':\s*return <EquipmentTab \/>;\s*case 'grimoire':\s*return <GrimoireTab \/>;\s*\}/s,
  );
});
