import type { ThreadEvent } from "@openai/codex-sdk";
import { describe, expect, it, vi } from "vitest";
import { readNdjson } from "../../src/core/shellCore.js";
import { authedDelete, authedGet, createCoreHarness, defaultRunEvents, jsonRequest, runBody } from "../helpers/coreHarness.js";
import { baseRun, userMessage } from "../helpers/registry.js";

describe("CodexShellCore public SSE", () => {
  it("persists and publishes text deltas before a turn completes, then replays them in order", async () => {
    const harness = createCoreHarness();
    const stream = harness.container.openRunStream();
    const response = await harness.core.fetch(jsonRequest("/v1/runs", runBody("Start streaming")));
    const { runId } = await response.json() as { runId: string };
    await stream.started;
    stream.emit(defaultRunEvents()[0]);
    stream.emit({ type: "item.completed", item: { type: "agent_message", id: "check-message", text: "Intermediate check", ...{ phase: "commentary" } } });
    await vi.waitFor(() => expect(harness.registry.getEventsAfter(runId, 0).some((event) => event.event.type === "message.commentary")).toBe(true));
    expect(harness.registry.getRun(runId)?.status).toBe("running");
    expect(harness.registry.getRun(runId)?.finalResponse).toBeNull();
    stream.emit({ type: "item.updated", item: { type: "agent_message", id: "message-1", text: "首" } });
    await vi.waitFor(() => expect(harness.registry.getEventsAfter(runId, 0).some((event) => event.event.type === "message.delta")).toBe(true));
    expect(harness.registry.getRun(runId)?.status).toBe("running");
    expect(harness.snapshots.keys()).toEqual([]);
    stream.emit({ type: "item.updated", item: { type: "agent_message", id: "message-1", text: "首字" } });
    stream.emit({ type: "item.completed", item: { type: "agent_message", id: "message-1", text: "首字" } });
    stream.emit(defaultRunEvents().at(-1)!);
    stream.close();
    await harness.drain();
    const events = harness.registry.getEventsAfter(runId, 0);
    expect(events.filter((event) => event.event.type === "message.delta").map((event) => event.event.data)).toEqual([
      { version: 1, runId, messageId: "message-1", delta: "首" },
      { version: 1, runId, messageId: "message-1", delta: "字" },
    ]);
    const replay = await harness.core.fetch(authedGet(`/v1/runs/${runId}/events`));
    const text = await replay.text();
    expect(text).toContain('"delta":"首"');
    expect(text).toContain('"delta":"字"');
    expect(text.indexOf("message.commentary")).toBeLessThan(text.indexOf("message.delta"));
    expect(text.indexOf("message.delta")).toBeLessThan(text.indexOf("message.completed"));
    expect(harness.registry.getRun(runId)?.finalResponse).toBe("首字");
  });

  it("replays after Last-Event-ID without exposing SDK reasoning, tools, or raw events", async () => {
    const harness = createCoreHarness();
    await harness.send(runBody("hello"));

    const response = await harness.core.fetch(
      authedGet("/v1/runs/run-1/events", "user-1", { "last-event-id": "1" }),
    );
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(text).not.toContain("id: 1\n");
    expect(text).toContain("id: 2\nevent: message.delta\n");
    expect(text).toContain('id: 4\nevent: message.completed\ndata: {"version":1,"runId":"run-1","messageId":"message-1","text":"done"}\n\n');
    expect(text).toContain("event: run.completed");
    expect(text).not.toMatch(/item\.updated|reasoning|usage/u);
  });

  it("exposes only the final assistant message after the Codex turn completes", async () => {
    const harness = createCoreHarness();
    const stream = harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    const response = await harness.core.fetch(authedGet("/v1/runs/run-1/events"));

    await stream.started;
    stream.emit(
      { type: "thread.started", thread_id: "thread-live" },
      agentEvent("item.completed", "Reading the workflow next.", "message-progress"),
      agentEvent("item.updated", "Visible"),
      agentEvent("item.completed", "Visible answer."),
      completedTurn(),
    );
    stream.close();
    const text = await response.text();
    await harness.drain();

    expect(text).toContain("event: message.completed");
    expect(text).toContain('"text":"Visible answer."');
    expect(text).not.toContain("Reading the workflow next.");
    expect(text.match(/event: message\.completed/gu)).toHaveLength(1);
    const history = await harness.core.fetch(authedGet("/v1/messages?threadId=gm%3Aanify-gm%3Adefault"));
    await expect(history.json()).resolves.toMatchObject({
      messages: [
        { role: "user", content: "hello" },
        { role: "assistant", content: "Visible answer." },
      ],
    });
  });

  it("limits one active run to eight SSE subscribers", async () => {
    const harness = createCoreHarness();
    harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    await vi.waitFor(() => expect(harness.registry.getRun("run-1")?.status).toBe("running"));
    const controllers = Array.from({ length: 9 }, () => new AbortController());
    const responses: Response[] = [];
    for (let index = 0; index < 8; index += 1) {
      responses.push(await harness.core.fetch(new Request("http://shell.test/v1/runs/run-1/events", {
        headers: { authorization: "Bearer user-1" },
        signal: controllers[index]?.signal,
      })));
    }
    const rejected = await harness.core.fetch(new Request("http://shell.test/v1/runs/run-1/events", {
      headers: { authorization: "Bearer user-1" },
      signal: controllers[8]?.signal,
    }));

    expect(responses.every((response) => response.status === 200)).toBe(true);
    expect(rejected.status).toBe(429);
    await expect(rejected.json()).resolves.toMatchObject({ code: "SSE_SUBSCRIBER_LIMIT" });
    controllers.forEach((controller) => controller.abort());
    await harness.core.fetch(jsonRequest("/v1/runs/run-1/cancel", {}));
    await harness.drain();
  });

  type Harness = ReturnType<typeof createCoreHarness>;
  const live = async (harness: Harness) => {
    const stream = harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    await stream.started;
    return stream;
  };
  const stored = (status: "queued" | "running") => async (harness: Harness) => {
    const run = baseRun({ status });
    harness.registry.createQueuedRun(run, userMessage(run));
  };
  const cancel = (harness: Harness) => harness.core.fetch(jsonRequest("/v1/runs/run-1/cancel", {}));
  it.each<[string, string, (harness: Harness) => Promise<unknown>, (harness: Harness) => unknown]>([
    ["fails", "run.failed", stored("queued"), (harness) => { harness.container.runResponseStatus = 503; return harness.core.executeQueuedRun("run-1"); }],
    ["is cancelled", "run.cancelled", live, cancel],
    ["is cancelled in the queue", "run.cancelled", stored("queued"), cancel],
    ["is never delivered", "run.failed", stored("queued"), (harness) => harness.core.failExhaustedRun("run-1")],
    ["was cut off by a restart", "run.failed", stored("running"), (harness) => harness.core.executeQueuedRun("run-1")],
    ["stops with its container", "run.failed", live, (harness) => harness.core.interruptActiveRuns()],
    ["is deleted with all data", "run.cancelled", live, (harness) => harness.core.fetch(authedDelete("/v1/user-data"))],
  ])("tells the player and ends the stream when the run %s", async (_name, event, begin, end) => {
    const harness = createCoreHarness();
    await begin(harness);
    const followed = await harness.core.fetch(authedGet("/v1/runs/run-1/events"));
    await end(harness);
    expect(await followed.text()).toContain(`event: ${event}
`);
    await harness.drain();
  });

  it("gives a player who left room to follow the run again", async () => {
    const harness = createCoreHarness();
    await live(harness);
    const follow = async (signal?: AbortSignal) => (await harness.core.fetch(new Request("http://shell.test/v1/runs/run-1/events", {
      headers: { authorization: "Bearer user-1" }, signal,
    }))).status;
    const pages = Array.from({ length: 8 }, () => new AbortController());
    for (const page of pages) expect(await follow(page.signal)).toBe(200);
    expect(await follow()).toBe(429);
    pages[0]!.abort();
    expect(await follow()).toBe(200);
    await cancel(harness);
    await harness.drain();
  });

  it("drops a slow subscriber above 256 KiB pending output while GET still recovers terminal state", async () => {
    const harness = createCoreHarness();
    const stream = harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    const slow = await harness.core.fetch(authedGet("/v1/runs/run-1/events"));
    const chunk = "x".repeat(2048);
    let text = "";
    await stream.started;
    stream.emit({ type: "thread.started", thread_id: "thread-slow" });
    for (let index = 0; index < 128; index += 1) {
      text += chunk;
      stream.emit(agentEvent("item.updated", text));
    }
    stream.emit(agentEvent("item.completed", text), completedTurn());
    stream.close();
    await harness.drain();

    await expect(slow.text().catch(() => "slow subscriber closed")).resolves.toBe("slow subscriber closed");
    const terminal = await harness.core.fetch(authedGet("/v1/runs/run-1"));
    expect(terminal.status).toBe(200);
    await expect(terminal.json()).resolves.toMatchObject({
      status: "completed",
      finalResponse: text,
    });
  });

  it("replays a long reply that is still being written to a player who reloads, and then goes on", async () => {
    const harness = createCoreHarness();
    const stream = harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    await stream.started;
    const written = Array.from({ length: 3000 }, (_, index) => agentEvent("item.updated", "字".repeat(index + 1)));
    stream.emit({ type: "thread.started", thread_id: "019d0000-0000-7000-8000-000000000001" });
    for (const event of written) stream.emit(event);
    await vi.waitFor(() => expect(harness.registry.getEventsAfter("run-1", 0)).toHaveLength(3001), { timeout: 5_000 });

    const reloaded = await harness.core.fetch(authedGet("/v1/runs/run-1/events"));
    stream.emit(agentEvent("item.completed", "字".repeat(3000)), completedTurn());
    stream.close();
    const text = await reloaded.text();
    await harness.drain();
    expect(new TextEncoder().encode(text).byteLength).toBeGreaterThan(256 * 1024);
    expect(text.match(/^event: message\.delta$/gmu)).toHaveLength(3000);
    expect([...text.matchAll(/^id: (\d+)$/gmu)].map(([, id]) => Number(id))).toEqual(harness.registry.getEventsAfter("run-1", 0).map(({ seq }) => seq));
    expect(text).toContain("event: run.completed");
  });

  it("streams long agent messages without publishing reasoning item updates", async () => {
    const harness = createCoreHarness();
    const text = "x".repeat(2055);
    harness.container.runEvents = [
      { type: "thread.started", thread_id: "thread-event-cap" },
      { type: "item.updated", item: { id: "private", type: "reasoning", text: "private reasoning" } },
      ...Array.from({ length: text.length }, (_, index) => agentEvent("item.updated", text.slice(0, index + 1))),
      agentEvent("item.completed", text),
      completedTurn(),
    ];

    await harness.send(runBody("hello"));

    expect(harness.registry.getRun("run-1")).toMatchObject({ status: "completed", finalResponse: text });
    const events = harness.registry.getEventsAfter("run-1", 0);
    const deltas = events.filter((event) => event.event.type === "message.delta");
    expect(deltas).toHaveLength(text.length);
    expect(deltas.map((event) => event.event.type === "message.delta" ? event.event.data.delta : "").join("")).toBe(text);
    expect(JSON.stringify(events)).not.toContain("private reasoning");
    expect(events.at(-1)?.event.type).toBe("run.completed");
  });

  it("fails with RUN_OUTPUT_LIMIT when the final assistant message exceeds 256 KiB", async () => {
    const harness = createCoreHarness();
    harness.container.runEvents = [
      { type: "thread.started", thread_id: "thread-output-cap" },
      agentEvent("item.completed", "x".repeat(256 * 1024 + 1)),
      completedTurn(),
    ];

    await harness.send(runBody("hello"));

    expect(harness.registry.getRun("run-1")).toMatchObject({
      status: "failed",
      error: "RUN_OUTPUT_LIMIT",
      finalResponse: null,
    });
    expect(harness.container.countCalls("/internal/sessions/export")).toBe(0);
  });

  it("closes the answer of the container when it gives a run up, because the container does not sleep before that", async () => {
    const harness = createCoreHarness();
    const stream = harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    await stream.started;
    stream.emit(agentEvent("item.updated", "x".repeat(256 * 1024 + 1)));
    await harness.drain();
    expect(harness.registry.getRun("run-1")).toMatchObject({ status: "failed", error: "RUN_OUTPUT_LIMIT" });
    expect(stream.aborted).toBe(true);
  });

  it("rejects an NDJSON line above 2 MiB before decoding it", async () => {
    const oversized = new Uint8Array(2 * 1024 * 1024 + 1).fill(0x61);
    const events = readNdjson(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(oversized);
        controller.close();
      },
    }));

    await expect(events.next()).rejects.toThrow("RUN_OUTPUT_LIMIT");
  });

  it("decodes an NDJSON UTF-8 code point split across transport chunks", async () => {
    const encoded = new TextEncoder().encode(`${JSON.stringify(agentEvent("item.completed", "她"))}\n`);
    const splitAt = encoded.indexOf(0xe5) + 1;
    const events = readNdjson(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoded.slice(0, splitAt));
        controller.enqueue(encoded.slice(splitAt));
        controller.close();
      },
    }));

    await expect(events.next()).resolves.toMatchObject({
      done: false,
      value: { item: { text: "她" } },
    });
  });

  it("sends heartbeats and does not cancel a run when a browser subscriber disconnects", async () => {
    const harness = createCoreHarness({ heartbeatIntervalMs: 5 });
    const stream = harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    const browser = new AbortController();
    const response = await harness.core.fetch(new Request("http://shell.test/v1/runs/run-1/events", {
      headers: { authorization: "Bearer user-1" },
      signal: browser.signal,
    }));
    const reader = response.body?.getReader();
    const decoder = new TextDecoder();
    const connected = decoder.decode((await reader?.read())?.value);
    let heartbeat = "";
    for (let index = 0; index < 4 && !heartbeat.includes(": heartbeat"); index += 1) {
      heartbeat += decoder.decode((await reader?.read())?.value);
    }
    expect(connected).toContain(": connected");
    expect(heartbeat).toContain(": heartbeat");

    browser.abort();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(stream.aborted).toBe(false);
    expect(harness.registry.getRun("run-1")?.status).toBe("running");

    await harness.core.fetch(jsonRequest("/v1/runs/run-1/cancel", {}));
    await harness.drain();
    expect(stream.aborted).toBe(true);
  });
});

function agentEvent(
  type: "item.updated" | "item.completed",
  text: string,
  id = "message-live",
): ThreadEvent {
  return {
    type,
    item: { id, type: "agent_message", text },
  };
}

function completedTurn(): ThreadEvent {
  return {
    type: "turn.completed",
    usage: { input_tokens: 1, cached_input_tokens: 0, output_tokens: 1, reasoning_output_tokens: 0 },
  };
}
