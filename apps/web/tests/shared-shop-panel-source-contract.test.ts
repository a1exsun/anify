import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const shop = read('../src/components/panels/ShopPanel.tsx');
const worldContext = read('../src/contexts/WorldContext.tsx');
const worldTypes = read('../src/types/world-metadata.ts');


test('the shop renders only listed current-town items at canonical gold prices', () => {
  assert.match(worldContext, /export function useWorldItems\(\): Item\[\]/);
  assert.match(worldContext, /return currentWorld\?\.items \?\? \[\];/);
  assert.match(worldTypes, /price: number;/);
  assert.match(shop, /listedIds\.has\(item\.id\)/);
  assert.match(shop, /\{items\.map\(\(item\) => \{/);
  assert.match(shop, /const gold = \(save\?\.player \?\? DEFAULT_PLAYER\)\.gold;/);
  assert.match(shop, /const canAfford = gold >= item\.price;/);
  assert.doesNotMatch(shop, /ShopItem|category|stock|discount|cart|gem|token|currency/);
});

test('each purchase dispatches one canonical Engine command and exposes failures', () => {
  assert.match(shop, /const buyItem = async \(item: Item\) => \{/);
  assert.match(shop, /if \(!ready \|\| buyingItemId \|\| gold < item\.price\) return;/);
  assert.match(shop, /await dispatch\(`explore\.buy \$\{item\.id\} 1`\)/);
  assert.match(shop, /if \(!result\.success\) setError\(result\.message\);/);
  assert.match(shop, /role="alert"/);
  assert.match(shop, /disabled=\{!ready \|\| Boolean\(buyingItemId\) \|\| !canAfford\}/);
});
