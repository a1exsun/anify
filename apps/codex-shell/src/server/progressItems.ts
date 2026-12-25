import type { ThreadItem } from "@openai/codex-sdk";

// Keep native lifecycle information, without transporting tool payloads or reasoning text.
export function nativeProgressItem(item: {
  id: string;
  type: string;
  server?: string;
  tool?: string;
  status?: string;
}, completed: boolean): ThreadItem | null {
  const status = !completed ? "in_progress"
    : item.status === "failed" || item.status === "declined" ? "failed" : "completed";
  switch (item.type) {
    case "reasoning":
      return { id: item.id, type: "reasoning", text: "" };
    case "mcpToolCall":
      return { id: item.id, type: "mcp_tool_call", server: item.server ?? "", tool: item.tool ?? "", arguments: {}, status };
    case "commandExecution":
      return { id: item.id, type: "command_execution", command: "", aggregated_output: "", status };
    case "webSearch":
      return { id: item.id, type: "web_search", query: "" };
    default:
      return null;
  }
}
