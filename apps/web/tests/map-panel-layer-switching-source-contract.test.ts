import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function read(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

const mapPanelSource = read('../src/components/panels/MapPanel.tsx');
const regionMapViewSource = read('../src/components/map/RegionMapView.tsx');
const noviceBranchMapSource = read('../src/components/map/NoviceBranchFixedMap.tsx');
const mapStoreSource = read('../src/stores/mapStore.ts');

test('MapPanel delegates realm selection to mapStore and forwards layer-switch props into RegionMapView', () => {
  assert.match(
    mapPanelSource,
    /const handleSelectRealm = useCallback\(\(realmId: string\) => \{\s*selectRealm\(realmId\);\s*\}, \[selectRealm\]\);/,
  );
  assert.match(
    mapPanelSource,
    /<RegionMapView[\s\S]*selectedRealmId=\{selectedRealmId\}[\s\S]*currentLocationId=\{currentLocationId\}[\s\S]*onSelectRealm=\{handleSelectRealm\}[\s\S]*onBack=\{stepBack\}/s,
  );
});

test('mapStore keeps only realm selection, current location, and the two required graph layers', () => {
  assert.match(
    mapStoreSource,
    /type MapZoomLevel = 'realm' \| 'town';/,
  );
  assert.match(
    mapStoreSource,
    /selectRealm: \(realmId\) => set\(\{\s*selectedRealmId: realmId,\s*zoomLevel: realmId === 'anthromyth' \? 'town' : 'realm',\s*\}\),/s,
  );
  assert.match(mapStoreSource, /stepBack:[\s\S]*?zoomLevel: 'realm',[\s\S]*?selectedRealmId: null,/s);
  assert.doesNotMatch(mapStoreSource, /selectedRegionId|selectedLocationId|canTravel|enterNoviceMap|openMap/);
});

test('RegionMapView only renders the back button in town zoom and resets or clamps pan state across layer changes', () => {
  assert.match(
    regionMapViewSource,
    /\{zoomLevel === 'town' && \(\s*<button[\s\S]*onClick=\{onBack\}[\s\S]*aria-label=\{t\('panel\.map\.aria\.back'\)\}/s,
  );
  assert.match(
    regionMapViewSource,
    /const maxOffsetX = Math\.max\(0, \(rect\.width \* mapScale - rect\.width\) \/ 2\);[\s\S]*const maxOffsetY = Math\.max\(0, \(rect\.height \* mapScale - rect\.height\) \/ 2\);/s,
  );
  assert.match(
    regionMapViewSource,
    /useEffect\(\(\) => \{\s*setZoomScale\(1\);\s*setPan\(\{ x: 0, y: 0 \}\);\s*\}, \[zoomLevel\]\);/,
  );
  assert.match(
    regionMapViewSource,
    /useEffect\(\(\) => \{\s*const bounds = getPanBounds\(\);\s*setPan\(\(prev\) => \(\{\s*x: clamp\(prev\.x, bounds\.minX, bounds\.maxX\),\s*y: clamp\(prev\.y, bounds\.minY, bounds\.maxY\),\s*\}\)\);\s*\}, \[mapScale, zoomLevel\]\);/s,
  );
});

test('RegionMapView realm cards only allow accessible non-hidden anthromyth selection and key the active marker off selectedRealmId', () => {
  assert.match(
    regionMapViewSource,
    /const blocked = realm\.id !== 'anthromyth' \|\| realm\.fogState === 'hidden' \|\| !realm\.accessible;/,
  );
  assert.match(
    regionMapViewSource,
    /const isActive = selectedRealmId === realm\.id;/,
  );
  assert.match(
    regionMapViewSource,
    /onClick=\{\(\) => !blocked && onSelectRealm\(realm\.id\)\}/,
  );
  assert.match(
    regionMapViewSource,
    /disabled=\{blocked\}/,
  );
  assert.match(
    regionMapViewSource,
    /\{isActive && \(\s*<span className="mt-1 h-1\.5 w-1\.5 shrink-0 rounded-full bg-amber-300 shadow-\[0_0_8px_#fcd34d\]" \/>/,
  );
});

test('RegionMapView renders NoviceBranchFixedMap only at town zoom and passes currentLocationId through', () => {
  assert.match(
    regionMapViewSource,
    /\{zoomLevel === 'town' && \(\s*<div className="pointer-events-none absolute inset-0">\s*<NoviceBranchFixedMap[\s\S]*currentLocationId=\{currentLocationId \?\? null\}[\s\S]*\/>\s*<\/div>\s*\)\}/s,
  );
});

test('NoviceBranchFixedMap highlights currentLocationId for both town and adventure labels', () => {
  assert.match(noviceBranchMapSource, /const current = currentLocationId === location\.id;/);
  assert.match(noviceBranchMapSource, /if \(location\.type === 'adventure'\)/);
  assert.match(
    noviceBranchMapSource,
    /rounded-full[\s\S]*current \? 'border-yellow-200 bg-amber-800 text-yellow-200'/s,
  );
  assert.match(
    noviceBranchMapSource,
    /rounded-lg[\s\S]*current \? 'border-yellow-200 bg-blue-800'/s,
  );
});
