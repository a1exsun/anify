import assert from 'node:assert/strict';
import test from 'node:test';
import { KvDataProvider } from '../../src/adapters/server/KvDataProvider.ts';
import { resolveEngineLanguage } from '../../src/i18n.ts';
import type { WorldMetadata } from '@anify/module-contract';
import { getKvText } from '../../worker/kv-read.ts';

function createSourceWorld(): WorldMetadata {
  return {
    world: {
      id: 'anthromyth',
      name: 'Anthromyth',
      description: 'Source content used by the canonical normalizer.',
      version: '1',
      type: 'campaign',
      available: true,
    },
    areas: [],
    characters: [
      {
        id: 'iris',
        name: 'Iris',
        description: 'Crystal healer and merchant.',
        role: 'merchant',
        location: 'aurora-crystal-healer',
        baseFavorability: 0,
        attributes: { perception: 8, agility: 6, strength: 4, intelligence: 10, charisma: 9 },
      },
    ],
    starterKit: { enabled: true, grants: [{ itemId: 'common-longsword', quantity: 1 }] },
    equipment: [
      {
        id: 'common-longsword',
        name: 'Common Longsword',
        type: 'weapon',
        rarity: 'common',
        icon: 'sword',
        level: 1,
        stats: [{ name: 'ATK', value: 4 }],
        description: 'Starter weapon.',
      },
    ],
    items: [
      {
        id: 'healing-potion',
        name: 'Healing Potion',
        type: 'consumable',
        rarity: 'common',
        icon: 'potion',
        description: 'Restores HP.',
        stackable: true,
        maxStack: 99,
        price: 25,
        useAction: {
          target: 'self',
          conditions: [],
          effects: [{ type: 'heal', amount: 25, resource: 'hp' }],
        },
      },
    ],
    quests: [],
    interactions: {},
    realms: [],
    regions: [],
  } as unknown as WorldMetadata;
}

function createBundle() {
  const en = createSourceWorld();
  en.areas = Array.from({ length: 14 }, (_, index) => ({
    id: `studio-town-${index}`, name: `Town ${index}`, type: 'town' as const,
    mapX: index, mapY: index, icon: 'town', dangerLevel: 1,
    shopItemIds: ['healing-potion'], connectedAreas: [], unlocked: true,
  }));
  Object.assign(en.areas[13]!, { type: 'adventure', connectedAreas: ['studio-town-0'] });
  en.areas[0]!.connectedAreas = ['studio-town-13'];
  const zh = structuredClone(en);
  zh.world.name = 'Studio 中文世界';
  zh.areas[0]!.name = 'Studio 中文城镇';
  return { schemaVersion: 1, worldId: 'anthromyth', author: 'Anify', revision: 10, locales: {
    en: { metadata: en, campaigns: [] }, zh: { metadata: zh, campaigns: [] },
  } };
}

/** KV that pages its listing one key at a time, so every discovery test crosses page boundaries. */
function worldKv(values: Record<string, unknown>, reads: string[] = []) {
  const keys = Object.keys(values);
  return {
    get: async (key: string) => {
      reads.push(key);
      const value = values[key];
      return value === undefined || value === null ? null : typeof value === 'string' ? value : JSON.stringify(value);
    },
    list: async ({ prefix = '', cursor }: KVNamespaceListOptions) => {
      const matching = keys.filter((name) => name.startsWith(prefix));
      const index = Number(cursor ?? 0);
      const complete = index + 1 >= matching.length;
      return { keys: matching.slice(index, index + 1).map((name) => ({ name })), list_complete: complete, ...(complete ? {} : { cursor: String(index + 1) }) };
    },
  } as unknown as KVNamespace;
}

function providerFor(value: unknown, reads: string[] = []) {
  return new KvDataProvider(worldKv({ 'worlds:anthromyth:published': value }, reads));
}

test('published Studio content survives exactly: fourteen towns, stock, starter kit and prices', async () => {
  const bundle = createBundle();
  const reads: string[] = [];
  const provider = providerFor(bundle, reads);
  const world = await provider.loadWorld('anthromyth', 'en');
  assert.deepEqual(world, { ...bundle.locales.en.metadata, author: 'Anify', campaigns: [] });
  assert.equal(world.areas.length, 14);
  assert.equal(world.items.some((item) => item.id === 'return-scroll'), false);
  assert.deepEqual(await provider.listWorlds(), ['anthromyth']);
  assert.deepEqual(reads, ['worlds:anthromyth:published']);
});

test('language selection and campaigns come from the same cached published revision', async () => {
  const bundle = createBundle();
  const reads: string[] = [];
  const provider = providerFor(bundle, reads);
  assert.equal((await provider.loadWorld('anthromyth', 'zh')).areas[0]?.name, 'Studio 中文城镇');
  assert.equal((await provider.loadWorldMeta('anthromyth', 'zh')).name, 'Studio 中文世界');
  const { name, author } = await provider.loadWorldMeta('anthromyth', 'en');
  assert.deepEqual([name, author], [bundle.locales.en.metadata.world.name, 'Anify']);
  assert.deepEqual((await provider.loadWorld('anthromyth', 'zh')).campaigns, bundle.locales.zh.campaigns);
  assert.deepEqual(reads, ['worlds:anthromyth:published']);
});

test('a world without a publication cannot be loaded', async () => {
  const provider = providerFor(null);
  assert.equal(await provider.findWorld('anthromyth'), null);
  await assert.rejects(provider.loadWorld('anthromyth'), /Published world not found/);
});

test('invalid publication identity, version and missing locales fail closed', async () => {
  for (const change of [ { schemaVersion: 2 }, { worldId: 'other' }, { revision: 0.5 }, { locales: {} } ]) {
    await assert.rejects(providerFor({ ...createBundle(), ...change }).loadWorld('anthromyth'), /Invalid published world/);
  }
});


test('world discovery pages through KV and lists only enterable published snapshots', async () => {
  const bundle = createBundle();
  const world = (id: string, change: (copy: ReturnType<typeof createBundle>) => void = () => {}) => {
    const copy = structuredClone(bundle);
    copy.worldId = id;
    for (const locale of Object.values(copy.locales)) locale.metadata.world.id = id;
    change(copy);
    return copy;
  };
  const provider = new KvDataProvider(worldKv({
    'worlds:a:b:published': world('a:b'),
    'worlds::published': world(''),
    'worlds:broken-json:published': '{',
    'worlds:null-json:published': 'null',
    'worlds:renamed:published': world('other'),
    'worlds:old-schema:published': world('old-schema', (copy) => { copy.schemaVersion = 2; }),
    'worlds:no-areas:published': world('no-areas', (copy) => { delete (copy.locales.zh.metadata as Partial<WorldMetadata>).areas; }),
    'worlds:offline:published': world('offline', (copy) => { for (const locale of Object.values(copy.locales)) locale.metadata.world.available = false; }),
    'worlds:offline-zh:published': world('offline-zh', (copy) => { copy.locales.zh.metadata.world.available = false; }),
    'worlds:unplayable:published': world('unplayable', (copy) => { copy.locales.en.metadata.areas[13]!.unlocked = false; }),
    'worlds:anthromyth:published': bundle,
    'worlds:second:published': world('second'),
  }));
  assert.deepEqual(await provider.listWorlds(), ['anthromyth', 'second']);
  for (const id of ['', 'a:b', 'offline', 'offline-zh', 'unplayable', 'broken-json', 'missing']) assert.equal(await provider.findEnterableWorld(id), null, id);
  assert.deepEqual(await new KvDataProvider(worldKv({})).listWorlds(), []);
  await assert.rejects(new KvDataProvider({ get: async () => { throw new Error('KV unavailable'); } } as unknown as KVNamespace).findEnterableWorld('second'), /KV unavailable/);
});

test('an uppercase Chinese locale is still Chinese', () => {
  assert.equal(resolveEngineLanguage('ZH-CN'), 'zh');
});

test('a KV read that fails twice is repeated, and a lasting failure is an error', async () => {
  const flaky = (failures: number) => ({ get: async () => {
    if (failures-- > 0) throw new Error('KV GET failed: 400 Bad Request');
    return 'value';
  } }) as unknown as KVNamespace;
  assert.equal(await getKvText(flaky(2), 'key'), 'value');
  await assert.rejects(getKvText(flaky(3), 'key'), /KV GET failed/);
});
