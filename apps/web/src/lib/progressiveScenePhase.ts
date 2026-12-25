export type ProgressiveScenePhase = "idle" | "loading" | "preview" | "ready";

export function isProgressiveSceneInteractive(phase: ProgressiveScenePhase): boolean {
  return phase === "preview" || phase === "ready";
}
