import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function read(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

const rootSource = read('../src/routes/__root.tsx');
const panelsBarrelSource = read('../src/components/panels/index.ts');
const gamePanelSource = read('../src/components/panels/GamePanel.tsx');
const interactionTypesSource = read('../src/types/interaction.ts');

test('__root imports and mounts shared overlays once outside route-local branches', () => {
  assert.match(
    panelsBarrelSource,
    /export \{ GamePanel \} from '\.\/GamePanel';[\s\S]*export \{ MapPanel \} from '\.\/MapPanel';/s,
  );
  assert.match(
    rootSource,
    /import \{ GamePanel, MapPanel \} from "\.\.\/components\/panels";/,
  );

  assert.match(rootSource, /const canRenderRouteContent = isPublic \|\| isAuthenticated === true;/);
  assert.match(
    rootSource,
    /\{canRenderRouteContent && \(\s*<>\s*\{isExploreLike \?\s*\([\s\S]*?<BackgroundMusicPlayer \/>\s*<\/div>\s*\)\s*:\s*\([\s\S]*?\{!isAdminRoute && <BackgroundMusicPlayer \/>\}\s*<\/div>\s*\)\s*\}[\s\S]*?<GamePanel \/>\s*<MapPanel \/>\s*<\/>\s*\)\}/s,
  );

  const gamePanelMatches = rootSource.match(/<GamePanel \/>/g) ?? [];
  const mapPanelMatches = rootSource.match(/<MapPanel \/>/g) ?? [];
  assert.equal(gamePanelMatches.length, 1);
  assert.equal(mapPanelMatches.length, 1);
});

test('GamePanel only renders supported non-map panel types from panelStore into GameOverlayPanel', () => {
  assert.match(
    gamePanelSource,
    /const \{ isOpen, activePanel, closePanel \} = usePanelStore\(\);[\s\S]*if \(!isOpen \|\| !activePanel\) \{\s*return null;\s*\}/s,
  );
  assert.match(
    gamePanelSource,
    /const PanelComponent = PANEL_COMPONENTS\[activePanel\.panelType\];[\s\S]*if \(!PanelComponent\) \{\s*return null;\s*\}/s,
  );
  assert.match(
    gamePanelSource,
    /<GameOverlayPanel[\s\S]*onClose=\{closePanel\}[\s\S]*>\s*<PanelComponent onClose=\{closePanel\} \/>\s*<\/GameOverlayPanel>/s,
  );

  const panels = [
    ['shop', 'ShopPanel'],
    ['tasks', 'TasksPanel'],
    ['character', 'CharacterPanel'],
    ['inventory', 'InventoryPanel'],
  ];
  assert.deepEqual(
    Array.from(gamePanelSource.matchAll(/^\s+([a-z]+): ([A-Z][A-Za-z]+Panel),$/gm), match => [match[1], match[2]]),
    panels,
  );
  for (const [type] of panels) {
    assert.ok(gamePanelSource.includes(`${type}: 'panel.game.${type}',`), `${type} title key`);
  }
  assert.match(gamePanelSource, /const title = titleKey \? t\(titleKey\) : undefined;/);
  assert.doesNotMatch(gamePanelSource, /^\s+map:/m);

  assert.match(
    interactionTypesSource,
    /export type PanelType = 'shop' \| 'storage' \| 'tasks' \| 'character' \| 'inventory' \| 'map';/,
  );
});
