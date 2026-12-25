import type { DataProvider } from '../../interfaces.ts';
import type { SceneConfig, WorldMetadata, WorldSummary } from '../../types/world-metadata.ts';
import type { CampaignMeta } from '../../campaign-types.ts';
import type { SaveLanguage } from '../../types/save.ts';
import { resolveWorldDefaultAreaId } from '../../app/world/resolveWorldDefaultArea.ts';
import { getKvText } from '../../../worker/kv-read.ts';

interface CatalogScene {
  id: string;
  name: string;
  description: string;
  thumbnail: string;
  sceneId: string;
  type: 'indoor' | 'outdoor' | 'fantasy';
  isUnlocked: boolean;
}

interface PublishedWorld {
  schemaVersion: 1;
  worldId: string;
  revision: number;
  locales: Record<SaveLanguage, { metadata: WorldMetadata; campaigns: CampaignMeta[]; sceneCatalog: CatalogScene[] }>;
}

type PublishedScene = CatalogScene & Pick<SceneConfig, 'splatUrl' | 'spawnPosition' | 'spawnRotation' | 'spawnPitch' | 'cameraHeight'>;

const PUBLISHED_KEY = /^worlds:([^:]+):published$/u;

class InvalidPublishedWorld extends Error {}

/** KV answered that the world has no publication; a failed read throws its own error instead. */
export class PublishedWorldNotFound extends Error {
  constructor(worldId: string) {
    super(`Published world not found in KV: ${worldId}`);
    this.name = 'PublishedWorldNotFound';
  }
}

/** A new save must start in a town from which the player can reach a playable adventure area. */
function isEnterable(metadata: WorldMetadata): boolean {
  const { world, areas } = metadata;
  if (world.available !== true) return false;
  if (![world.name, world.description, world.type].every((value) => typeof value === 'string') || !world.name.trim()) return false;
  if (![metadata.characters, metadata.equipment, metadata.items, metadata.quests].every(Array.isArray)) return false;
  const start = areas.find((area) => area.id === (world.campaignZero?.originAreaId ?? resolveWorldDefaultAreaId(metadata)));
  return start?.type === 'town' && areas.some((area) => area.type === 'adventure' && area.unlocked
    && (!world.campaignZero || area.id === world.campaignZero.areaId)
    && start.connectedAreas.includes(area.id) && area.connectedAreas.includes(start.id));
}

/** Studio publish snapshots are the sole source of runtime world content. */
export class KvDataProvider implements DataProvider {
  private readonly cache = new Map<string, PublishedWorld>();

  private readonly kv: KVNamespace;

  constructor(kv: KVNamespace) { this.kv = kv; }

  async listWorlds(): Promise<string[]> {
    const ids: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.kv.list({ prefix: 'worlds:', cursor });
      ids.push(...page.keys.flatMap(({ name }) => PUBLISHED_KEY.exec(name)?.[1] ?? []));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    // shortcut: reads every published snapshot, move summaries into KV key metadata when Studio publishes dozens of worlds
    const enterable = await Promise.all(ids.map(async (id) => await this.findEnterableWorld(id) ? id : null));
    return enterable.filter((id): id is string => id !== null);
  }

  /** The published revision a player may start or re-enter; malformed or unavailable worlds are null, KV failures throw. */
  async findEnterableWorld(worldId: string, language: SaveLanguage = 'en'): Promise<{ revision: number; world: WorldMetadata } | null> {
    if (!worldId || worldId.includes(':')) return null;
    try {
      const bundle = await this.loadPublished(worldId);
      if (!bundle) return null;
      const locales = [bundle.locales.en.metadata, bundle.locales.zh.metadata];
      return locales.every(isEnterable)
        ? { revision: bundle.revision, world: bundle.locales[language].metadata }
        : null;
    } catch (error) {
      // Malformed content surfaces as a rejected snapshot or a missing field.
      if (!(error instanceof InvalidPublishedWorld || error instanceof TypeError)) throw error;
      console.warn(JSON.stringify({ code: 'ANIFY_WORLD_NOT_ENTERABLE', worldId, message: error.message }));
      return null;
    }
  }

  private async loadPublished(worldId: string): Promise<PublishedWorld | null> {
    const cached = this.cache.get(worldId);
    if (cached) return cached;
    const text = await getKvText(this.kv, `worlds:${worldId}:published`);
    if (text === null) return null;
    let bundle: PublishedWorld | null;
    try { bundle = JSON.parse(text) as PublishedWorld | null; }
    catch { throw new InvalidPublishedWorld(`Invalid published world JSON: ${worldId}`); }
    if (!bundle) throw new InvalidPublishedWorld(`Invalid published world snapshot: ${worldId}`);
    if (bundle.schemaVersion !== 1 || bundle.worldId !== worldId || !Number.isSafeInteger(bundle.revision)) {
      throw new InvalidPublishedWorld(`Invalid published world snapshot: ${worldId}`);
    }
    for (const language of ['en', 'zh'] as const) {
      const locale = bundle.locales?.[language];
      if (locale?.metadata?.world?.id !== worldId || !Array.isArray(locale.campaigns)) {
        throw new InvalidPublishedWorld(`Invalid published world locale: ${worldId}/${language}`);
      }
    }
    this.cache.set(worldId, bundle);
    return bundle;
  }

  async findWorld(worldId: string, language: SaveLanguage = 'en'): Promise<WorldMetadata | null> {
    const bundle = await this.loadPublished(worldId);
    if (!bundle) return null;
    const locale = bundle.locales[language];
    return { ...locale.metadata, campaigns: locale.campaigns };
  }

  async loadWorld(worldId: string, language: SaveLanguage = 'en'): Promise<WorldMetadata> {
    const world = await this.findWorld(worldId, language);
    if (!world) throw new PublishedWorldNotFound(worldId);
    return world;
  }

  async loadWorldMeta(worldId: string, language: SaveLanguage = 'en'): Promise<WorldSummary> {
    const { id, name, description, type, coverImage, available } = (await this.loadWorld(worldId, language)).world;
    return { id, name, description, type, coverImage, available };
  }

  async loadSceneCatalog(worldId: string, language: SaveLanguage = 'en'): Promise<PublishedScene[]> {
    const bundle = await this.loadPublished(worldId);
    if (!bundle) throw new PublishedWorldNotFound(worldId);
    const scenes = bundle.locales[language].sceneCatalog;
    if (!Array.isArray(scenes)) throw new Error(`Invalid published scene catalog: ${worldId}/${language}`);
    return scenes.map((entry) => {
      const scene = bundle.locales[language].metadata.scenes[entry.sceneId];
      if (!scene?.splatUrl) throw new Error(`Scene catalog reference is missing: ${entry.id}/${entry.sceneId}`);
      return { ...entry, splatUrl: scene.splatUrl, spawnPosition: scene.spawnPosition,
        spawnRotation: scene.spawnRotation ?? 0, spawnPitch: scene.spawnPitch ?? 0,
        cameraHeight: scene.cameraHeight ?? scene.floorY + 0.88 };
    });
  }

  async loadCampaigns(worldId: string, language: SaveLanguage = 'en'): Promise<CampaignMeta[]> {
    const bundle = await this.loadPublished(worldId);
    if (!bundle) throw new PublishedWorldNotFound(worldId);
    return bundle.locales[language].campaigns;
  }
}
