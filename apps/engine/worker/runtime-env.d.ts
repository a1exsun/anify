/** Private RPC to Studio's GamePlayerEntrypoint. Results stay unknown until the game routes check them. */
interface GameStudio {
  listPublished(): Promise<unknown>;
  launchPublished(input: { pointId: string; sha256: string; launchId: string }): Promise<unknown>;
}

/** Secrets and local overrides, which wrangler.jsonc does not list. Both Env and Cloudflare.Env extend this generated interface. */
interface __BaseEnv_Env {
  ANIFY_ENABLE_MCP_TRACE?: string;
  ANIFY_E2E_AUTH_TOKEN?: string;
  ANIFY_E2E_DICE_SEED?: string;
  ANIFY_MEDIA_SIGNING_KEY?: string;
  OIY_IMAGE_ENDPOINT?: string;
  OIY_VIDEO_ENDPOINT?: string;
  OIY_API_KEY?: string;
}
