import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function read(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

const mapPanelSource = read('../src/components/panels/MapPanel.tsx');
const mapStoreSource = read('../src/stores/mapStore.ts');
const panelStoreSource = read('../src/stores/panelStore.ts');
const inputStateSource = read('../src/components/GaussSplattingScene/inputState.ts');

test('panelStore carries map panel config and MapPanel only opens for an active map panel', () => {
  assert.match(
    panelStoreSource,
    /openPanel: \(panelType, config = \{\}\) =>\s*set\(\{\s*activePanel: \{\s*panelType,\s*\.\.\.config,\s*\},\s*isOpen: true,\s*\}\),/s,
  );
  assert.match(
    panelStoreSource,
    /closePanel: \(\) =>\s*set\(\{\s*isOpen: false,\s*activePanel: null,\s*\}\),/s,
  );
  assert.match(
    mapPanelSource,
    /const \{ isOpen, activePanel, closePanel \} = usePanelStore\(\);[\s\S]*const isMapOpen = isOpen && activePanel\?\.panelType === 'map';/s,
  );
  assert.match(mapPanelSource, /if \(!isMapOpen\) \{\s*return null;\s*\}/);
});

test('MapPanel always opens at the read-only realm root', () => {
  assert.match(
    mapPanelSource,
    /useEffect\(\(\) => \{\s*if \(!isMapOpen\) return;\s*useMapStore\.setState\(\{\s*zoomLevel: 'realm',\s*selectedRealmId: null,\s*\}\);\s*\}, \[isMapOpen\]\);/s,
  );
  assert.doesNotMatch(mapPanelSource, /travelEnabled|map\.travel|enterNoviceMap/);
});

test('MapPanel close behavior delegates to closeMap plus closePanel and cleanup always closes the map store', () => {
  assert.match(
    mapPanelSource,
    /const handleClose = useCallback\(\(\) => \{\s*closeMap\(\);\s*closePanel\(\);\s*\}, \[closeMap, closePanel\]\);/,
  );
  assert.match(
    mapPanelSource,
    /useEffect\(\(\) => \{\s*return \(\) => closeMap\(\);\s*\}, \[closeMap\]\);/,
  );
  assert.match(mapPanelSource, /const \{[\s\S]*closeMap,[\s\S]*\} = useMapStore\(\);/s);
  assert.match(
    mapPanelSource,
    /return createPortal\([\s\S]*onClick=\{handleClose\}[\s\S]*document\.body,\s*\);/s,
  );
});

test('MapPanel disables scene input only while the map panel is open', () => {
  assert.match(
    inputStateSource,
    /export function setInputDisabled\(disabled: boolean\) \{\s*inputState\.disabled = disabled;\s*\}/,
  );
  assert.match(
    mapPanelSource,
    /useEffect\(\(\) => \{\s*if \(!isMapOpen\) return;\s*setInputDisabled\(true\);\s*return \(\) => setInputDisabled\(false\);\s*\}, \[isMapOpen\]\);/s,
  );
});

test('mapStore close and back both return to the realm root without travel state', () => {
  assert.match(
    mapStoreSource,
    /closeMap: \(\) =>\s*set\(\{\s*zoomLevel: 'realm',\s*selectedRealmId: null,\s*\}\),/s,
  );
  assert.match(
    mapStoreSource,
    /stepBack: \(\) => \{\s*const \{ zoomLevel \} = get\(\);\s*if \(zoomLevel === 'town'\) \{\s*set\(\{\s*zoomLevel: 'realm',\s*selectedRealmId: null,\s*\}\);\s*\}\s*\},/s,
  );
  assert.doesNotMatch(mapStoreSource, /isOpen|canTravel|selectedLocationId|selectedRegionId|enterNoviceMap/);
});
