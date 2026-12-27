/// <reference types="vite/client" />

interface ImportMeta {
  readonly env: ImportMetaEnv
}

interface ImportMetaEnv {
  readonly VITE_STUDIO_API_URL: string
  readonly VITE_WEB_ORIGIN: string
  readonly VITE_GAME_ORIGIN?: string
  /** Set only by `node --run dev` of the repository. */
  readonly VITE_AUTH_EMULATOR?: string
}
