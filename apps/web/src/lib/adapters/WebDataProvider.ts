import type {
  WorldMetadata,
} from '@/types/world-metadata';
import { api } from '@/lib/api';
import i18n from '@/i18n';
import { normalizeAppLanguage } from '@/i18n/types';
import {
  expectWorldMetadataResponse,
} from '@/lib/worldApiResponse';

export class WebDataProvider {
  private cache = new Map<string, WorldMetadata>();

  private getCurrentLanguage(): string {
    return normalizeAppLanguage(i18n.resolvedLanguage ?? i18n.language);
  }

  async loadWorld(worldId: string, options?: { skipCache?: boolean }): Promise<WorldMetadata> {
    const language = this.getCurrentLanguage();
    const cacheKey = `${worldId}:${language}`;
    if (options?.skipCache) {
      for (const key of this.cache.keys()) {
        if (key.startsWith(`${worldId}:`)) {
          this.cache.delete(key);
        }
      }
    }
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;
    const encodedWorldId = encodeURIComponent(worldId);
    const metadataPath = `/v1/worlds/${encodedWorldId}/metadata?language=${encodeURIComponent(language)}`;
    const metadata = expectWorldMetadataResponse(
      // The caller reports a failure together with a way to try again.
      await api.request(metadataPath, { suppressGlobalError: true }),
      metadataPath,
    );

    this.cache.set(cacheKey, metadata);
    return metadata;
  }
}
