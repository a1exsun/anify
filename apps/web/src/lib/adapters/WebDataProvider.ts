import type { WorldMetadata } from '@/types/world-metadata';
import { api } from '@/lib/api';
import i18n from '@/i18n';
import { normalizeAppLanguage } from '@/i18n/types';
import { expectWorldMetadataResponse } from '@/lib/worldApiResponse';

const cache = new Map<string, WorldMetadata>();

export async function loadWorldMetadata(worldId: string): Promise<WorldMetadata> {
  const language = normalizeAppLanguage(i18n.resolvedLanguage ?? i18n.language);
  const path = `/v1/worlds/${encodeURIComponent(worldId)}/metadata?language=${encodeURIComponent(language)}`;
  const cached = cache.get(path);
  if (cached) return cached;
  // The caller reports a failure together with a way to try again.
  const metadata = expectWorldMetadataResponse(await api.request(path, { suppressGlobalError: true }), path);
  cache.set(path, metadata);
  return metadata;
}
