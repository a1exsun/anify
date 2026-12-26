import { expect, it } from "vitest";
import { nativeProgressItem } from "../src/server/progressItems.js";
import { progressForSdkEvent } from "../src/shared/runProgress.js";
import { authedGet, createCoreHarness, defaultRunEvents, runBody } from "./helpers/coreHarness.js";

it("projects native activity lifecycles without reasoning, commands, arguments, or results", () => {
  const item = {
    id: "tool-1", type: "mcpToolCall", server: "anify", tool: "anify_save_get", status: "inProgress",
    arguments: { token: "private-token" }, result: { save: "private-save" },
  };
  const started = nativeProgressItem(item, false)!;
  expect(started).toEqual({ id: "tool-1", type: "mcp_tool_call", server: "anify", tool: "anify_save_get", arguments: {}, status: "in_progress" });
  expect(progressForSdkEvent({ type: "item.started", item: started })).toEqual({ phase: "tool", state: "in_progress", tool: "anify_save_get" });
  const failed = nativeProgressItem({ ...item, status: "failed" }, true)!;
  expect(progressForSdkEvent({ type: "item.completed", item: failed })).toEqual({ phase: "tool", state: "failed", tool: "anify_save_get" });
  for (const type of ["reasoning", "commandExecution", "webSearch"]) {
    const native = { id: type, type, text: "private reasoning", command: "cat /secret", query: "private search" };
    const projected = nativeProgressItem(native, false)!;
    expect(JSON.stringify(projected)).not.toMatch(/private|secret/u);
    expect(progressForSdkEvent({ type: "item.started", item: projected })?.state).toBe("in_progress");
  }
  expect(nativeProgressItem({ id: "unknown", type: "newPrivateType" }, false)).toBeNull();
  expect(progressForSdkEvent({ type: "item.started", item: { ...started, type: "mcp_tool_call", server: "other", tool: "secret-tool", arguments: {}, status: "in_progress" } })).toEqual({ phase: "tool", state: "in_progress" });
});

it("persists progress for replay while keeping private data and progress out of message history", async () => {
  const harness = createCoreHarness();
  const item = {
    id: "tool-1", type: "mcp_tool_call" as const, server: "anify", tool: "anify_save_get",
    arguments: { token: "private-token" }, status: "in_progress" as const,
  };
  harness.container.runEvents = [
    { type: "turn.started" },
    { type: "item.completed", item: { id: "private", type: "reasoning", text: "private reasoning" } },
    { type: "item.started", item },
    { type: "item.completed", item: { ...item, status: "completed", result: { content: [], structured_content: "private-save" } } },
    ...defaultRunEvents(),
  ];
  await harness.send(runBody("Continue"));
  const events = harness.registry.getEventsAfter("run-1", 0);
  const progress = events.filter(event => event.event.type === "run.progress");
  expect(progress.map(event => event.event.data)).toEqual([
    { version: 1, runId: "run-1", progress: { phase: "thinking", state: "in_progress" } },
    { version: 1, runId: "run-1", progress: { phase: "thinking", state: "completed" } },
    { version: 1, runId: "run-1", progress: { phase: "tool", state: "in_progress", tool: "anify_save_get" } },
    { version: 1, runId: "run-1", progress: { phase: "tool", state: "completed", tool: "anify_save_get" } },
    { version: 1, runId: "run-1", progress: { phase: "finishing", state: "in_progress" } },
  ]);
  const response = await harness.core.fetch(authedGet("/v1/runs/run-1/events", "user-1", { "last-event-id": String(progress[1]!.seq) }));
  const replay = await response.text();
  expect(replay).toContain('"tool":"anify_save_get"');
  expect(replay).not.toContain('"phase":"thinking"');
  expect(replay).not.toMatch(/private-token|private-save|arguments|structured_content/u);
  const history = await harness.core.fetch(authedGet("/v1/messages?threadId=gm%3Aanify-gm%3Adefault"));
  expect(await history.json()).toMatchObject({ messages: [{ role: "user", content: "Continue" }, { role: "assistant", content: "done" }] });
});
