/// <reference types="vite/client" />

interface ImportMeta {
  readonly env: ImportMetaEnv
}

interface ImportMetaEnv {
  readonly VITE_STUDIO_API_URL?: string
  readonly VITE_SCENE_EDITOR_URL?: string
  readonly VITE_GAME_ORIGIN?: string
}
