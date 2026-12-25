import type { JsonObject, JsonValue, WorldSourceSnapshot } from './types'

const SCENE_GEOMETRY_FIELDS = [
  'splatUrl',
  'spawnPosition',
  'spawnRotation',
  'spawnPitch',
  'floorY',
  'cameraHeight',
  'groundY',
  'walls',
  'interactionPoints',
  'ambientLight',
  'skybox',
] as const

function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function applySceneGeometry(
  source: WorldSourceSnapshot,
  sceneId: string,
  scene: Record<string, unknown>
): WorldSourceSnapshot {
  const nextSource = structuredClone(source)
  for (const locale of ['zh', 'en'] as const) {
    const localizedScenes = nextSource.locales[locale].metadata.scenes
    if (!isJsonObject(localizedScenes)) {
      throw new Error(`${locale} scenes must be an object`)
    }
    const previous = localizedScenes[sceneId]
    if (!isJsonObject(previous)) {
      throw new Error(`${locale} scene ${sceneId} is missing`)
    }
    const nextScene = { ...previous }
    for (const field of SCENE_GEOMETRY_FIELDS) {
      const value = scene[field]
      if (value === undefined) delete nextScene[field]
      else nextScene[field] = value as JsonValue
    }
    localizedScenes[sceneId] = nextScene
  }
  return nextSource
}
