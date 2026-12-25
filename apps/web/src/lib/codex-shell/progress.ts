import type { CodexRunProgress } from "./types.ts";

const ANIFY_TOOL_ACTIVITIES: Readonly<Record<string, string>> = {
  anify_begin_operation: "checkProgress",
  anify_pending_turn_get: "checkProgress",
  anify_save_get: "readSave",
  anify_save_initialize: "prepareSave",
  anify_get_context: "readScene",
  anify_start_adventure: "prepareScene",
  roll_check: "rollCheck",
  anify_apply_gm_resolution: "saveProgress",
  anify_game_action: "gameAction",
  anify_memory_search: "readMemory",
  anify_memory_write: "saveMemory",
};

export function codexProgressActivity(progress: CodexRunProgress): string {
  return progress.phase === "tool"
    ? ANIFY_TOOL_ACTIVITIES[progress.tool ?? ""] ?? "tool"
    : progress.phase;
}
