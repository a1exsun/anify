// / <reference types="vite/client" />

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface ImportMetaEnv {
  /** The single apartment URL used by /explore. */
  readonly VITE_UE_SCENE_URL?: string;
  /** Set only by `node --run dev` of the repository. */
  readonly VITE_AUTH_EMULATOR?: string;
  readonly VITE_WEB_ORIGIN: string;
  readonly VITE_STUDIO_ORIGIN: string;
  readonly VITE_ADVENTURE_MEDIA_ORIGIN: string;
}
