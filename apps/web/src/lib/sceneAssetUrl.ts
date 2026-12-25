const SCENE_ASSET_BASE_URL = '/r2/gs';

export function getSceneAssetBaseUrl(): string {
  return SCENE_ASSET_BASE_URL;
}

export function getSceneSplatAssetUrl(sceneId: string): string {
  return `${getSceneAssetBaseUrl()}/${sceneId}_500k.spz`;
}
