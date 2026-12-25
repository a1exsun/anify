import type { ThreadEvent } from "@openai/codex-sdk";
import type { RunProgress } from "./types.js";

export function progressForSdkEvent(event: ThreadEvent): RunProgress | null {
  if (event.type === "turn.started") return { phase: "thinking", state: "in_progress" };
  if (event.type === "turn.completed") return { phase: "finishing", state: "in_progress" };
  if (event.type !== "item.started" && event.type !== "item.completed") return null;
  const item = event.item;
  const state = event.type === "item.started" ? "in_progress"
    : "status" in item && item.status === "failed" ? "failed" : "completed";
  switch (item.type) {
    case "reasoning": return { phase: "thinking", state };
    case "command_execution": return { phase: "working", state };
    case "web_search": return { phase: "searching", state };
    case "agent_message":
      return event.type === "item.started" ? { phase: "responding", state } : null;
    case "mcp_tool_call":
      return {
        phase: "tool", state,
        ...(item.server === "anify" && /^[a-z][a-z0-9_]{0,79}$/u.test(item.tool) ? { tool: item.tool } : {}),
      };
    default: return null;
  }
}
