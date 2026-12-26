/** Private RPC to Studio's GamePlayerEntrypoint. Results stay unknown until the game routes check them. */
interface GameStudio {
  listPublished(): Promise<unknown>;
  launchPublished(input: { pointId: string; sha256: string; launchId: string }): Promise<unknown>;
}
