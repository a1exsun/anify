import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const graph = read('../src/components/map/NoviceBranchFixedMap.tsx');
const mapPanel = read('../src/components/panels/MapPanel.tsx');
const worldTypes = read('../src/types/world-metadata.ts');

test('the map renders metadata areas and unique connected-area edges without hardcoded nodes', () => {
  assert.match(worldTypes, /connectedAreas: string\[\];/);
  assert.doesNotMatch(worldTypes, /dialogueTree|DialogueTree|TownInteractionPoint|towns\?:|interactions\?:/);
  assert.match(graph, /new Map\(locations\.map\(\(location\) => \[location\.id, location\]\)\)/);
  assert.match(graph, /for \(const connectedAreaId of from\.connectedAreas\)/);
  assert.match(graph, /const key = \[from\.id, to\.id\]\.sort\(\)\.join\('::'\);/);
  assert.match(graph, /\{edges\.map\(\(\{ key, from, to \}\) => \(/);
  assert.match(graph, /\{locations\.map\(\(location\) => \{/);
  assert.doesNotMatch(graph, /NOVICE_NODES|anthromythNoviceData|noviceBranchGraph/);
});

test('the graph keeps adventure names readable in a numbered legend instead of overlapping node labels', () => {
  assert.match(graph, /const adventureLocations = useMemo/);
  assert.match(graph, /const adventureNumberById = useMemo/);
  assert.match(graph, /aria-label=\{t\('panel\.map\.adventureLegend'\)\}/);
  assert.match(graph, /\{adventureNumberById\.get\(location\.id\)\}/);
  assert.match(graph, /<span className="min-w-0">\{location\.name\}<\/span>/);
});

test('the Gamebar map is a read-only projection and owns no travel command or route transition', () => {
  assert.match(mapPanel, /Gamebar map is always read-only and opens at the realm root/);
  assert.match(mapPanel, /locations=\{locations\}/);
  assert.doesNotMatch(mapPanel, /useDispatch|useNavigate|map\.travel|onSelectLocation|travelEnabled|travelReady/);
  assert.doesNotMatch(graph, /onClick|button|useDispatch|map\.travel/);
});
