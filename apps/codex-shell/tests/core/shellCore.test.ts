import type { ThreadEvent } from "@openai/codex-sdk";
import { describe, expect, it, vi } from "vitest";
import { readNdjson } from "../../src/core/shellCore.js";
import {
  authedDelete,
  authedGet,
  createCoreHarness,
  defaultRunEvents,
  jsonRequest,
  runBody,
} from "../helpers/coreHarness.js";
import { baseRun, userMessage } from "../helpers/registry.js";

describe("CodexShellCore resource API", () => {
  it.each((["nsfwEnabled", "debug"] as const).flatMap((mode) => [undefined, false, true].map((value) => [mode, value] as const)))("persists %s=%s through the queue without changing visible input", async (mode, value) => {
    const harness = createCoreHarness();
    harness.failNextEnqueues();
    const body = { ...runBody("hello"), [mode]: value };
    const first = await harness.core.fetch(jsonRequest("/v1/runs", body, "user-1", "mode-retry"));
    expect(first.status).toBe(503);
    expect(harness.registry.getRun("run-1")?.[mode]).toBe(value ?? false);
    const replay = await harness.core.fetch(jsonRequest("/v1/runs", body, "user-1", "mode-retry"));
    expect(replay.status).toBe(202);
    await harness.drain();
    expect(harness.container.runPayloads()).toMatchObject([{ input: "hello", nsfwEnabled: mode === "nsfwEnabled" && value === true }]);
    // The container of a new release also gets requests from a Worker that does not know the field yet.
    expect((harness.container.runPayloads()[0] as { debug?: boolean }).debug).toBe(mode === "debug" && value ? true : undefined);
    expect(harness.registry.listMessages("user-1", "gm:anify-gm:default", 10).messages[0]?.content).toBe("hello");
    const changed = await harness.core.fetch(jsonRequest("/v1/runs", {
      ...body, [mode]: !(value ?? false),
    }, "user-1", "mode-retry"));
    expect(changed.status).toBe(409);
    expect(await changed.json()).toMatchObject({ code: "IDEMPOTENCY_KEY_REUSED" });
    expect(harness.container.runPayloads()).toHaveLength(1);
  });

  it.each(["nsfwEnabled", "debug"].flatMap((mode) => [null, "true", 1, {}, []].map((value) => [mode, value] as const)))("rejects an invalid %s: %j", async (mode, value) => {
    const harness = createCoreHarness();
    const response = await harness.core.fetch(jsonRequest("/v1/runs", { ...runBody("hello"), [mode]: value }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: `${mode} must be a boolean.` });
    expect(harness.registry.countActiveRuns()).toBe(0);
  });

  it("refuses a run that needs a model when none is configured, and accepts a debug run", async () => {
    const harness = createCoreHarness({ assertModelProvider: () => { throw new Error("OIY_PREVIEW_API_KEY is required."); } });
    const refused = await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello"), "user-1", "real"));
    expect(refused.status).toBe(503);
    expect(await refused.json()).toEqual({ code: "SHELL_CONFIGURATION_ERROR", error: "OIY_PREVIEW_API_KEY is required." });
    expect(harness.registry.countActiveRuns()).toBe(0);
    expect((await harness.core.fetch(jsonRequest("/v1/runs", { ...runBody("hello"), debug: true }, "user-1", "debug"))).status).toBe(202);
  });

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

  it.each([
    ["ends", undefined],
    ["breaks", "Network connection lost."],
  ])("calls a run interrupted when the stream of the container %s before the turn does", async (_name, reason) => {
    const loggedErrors = captureErrors();
    const harness = createCoreHarness();
    const stream = harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    await stream.started;
    stream.emit(defaultRunEvents()[0]!);
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (reason) stream.error(new Error(reason));
    else stream.close();
    await harness.drain();
    expect(harness.registry.getRun("run-1")).toMatchObject({ status: "failed", error: "RUN_INTERRUPTED" });
    expect(loggedErrors()).toEqual([{ code: "CODEX_RUN_FAILED", runId: "run-1", failureCode: "RUN_INTERRUPTED", ...(reason ? { reason } : {}) }]);
  });

  it.each([
    ["/internal/run-stream", "RUN_EXECUTION_FAILED"],
    ["/internal/sessions/restore", "SESSION_SNAPSHOT_INVALID"],
  ])("logs the status when the container refuses %s, without its answer", async (path, failureCode) => {
    const harness = createCoreHarness();
    await harness.send(runBody("baseline", ["anify-lynn"]));
    harness.container.setHandler(path, () => Response.json({ error: "private" }, { status: 503 }));
    const loggedErrors = captureErrors();
    await harness.send(runBody("hello", ["anify-lynn"]));
    expect(harness.registry.getRun("run-2")).toMatchObject({ status: "failed", error: failureCode });
    expect(loggedErrors()).toEqual([{ code: "CODEX_RUN_FAILED", runId: "run-2", failureCode, status: 503 }]);
  });

  it("ends active executions when the container stops while retaining the last successful snapshot", async () => {
    const harness = createCoreHarness();
    await harness.send(runBody("baseline", ["anify-lynn"]));
    const baseline = structuredClone(harness.registry.getRun("run-1")!.thread);
    const savedObjects = harness.snapshots.keys();
    harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("interrupt", ["anify-lynn"])));
    await vi.waitFor(() => expect(harness.registry.getRun("run-2")?.status).toBe("running"));
    const response = await harness.core.fetch(authedGet("/v1/runs/run-2/events"));
    const streamText = response.text();
    await harness.core.interruptActiveRuns();
    await harness.core.interruptActiveRuns();
    await harness.drain();
    expect(harness.registry.getRun("run-2")).toMatchObject({status:"failed",error:"RUN_INTERRUPTED"});
    expect(harness.registry.getRun("run-1")?.thread).toEqual(baseline);
    expect(harness.snapshots.keys()).toEqual(savedObjects);
    expect((await streamText).match(/event: run.failed/g)).toHaveLength(1);
    harness.container.resetHandler("/internal/run-stream");
    await harness.send(runBody("retry", ["anify-lynn"]));
    expect(harness.registry.getRun("run-3")?.status).toBe("completed");
    expect(harness.registry.getRun("run-3")?.codexThreadId).toBe(baseline.codexThreadId);
    expect(harness.container.countCalls("/internal/sessions/restore")).toBe(2);
  });

  it("completes a run whose container exits right after it sent the snapshot", async () => {
    const harness = createCoreHarness();
    const put = harness.snapshots.put.bind(harness.snapshots);
    harness.snapshots.put = async (...args) => {
      await harness.core.interruptActiveRuns();
      return put(...args);
    };
    await harness.send(runBody("hello"));
    expect(harness.registry.getRun("run-1")).toMatchObject({ status: "completed", error: null });
  });

  it("does not fail queued work that has no execution in the stopped container", async () => {
    const harness = createCoreHarness();
    const queued = baseRun();
    harness.registry.createQueuedRun(queued, userMessage(queued));
    await harness.core.interruptActiveRuns();
    expect(harness.registry.getRun(queued.runId)?.status).toBe("queued");
  });

  it("does not expose the retired Memory REST forwarding path", async () => {
    const harness = createCoreHarness();

    const response = await harness.core.fetch(
      authedGet("/api/v1/memories?worldId=anthromyth"),
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Not found." });
    expect(harness.container.countCalls("/api/v1/memories")).toBe(0);
  });

  it("[CORE-RUN-002] requires Firebase auth, Idempotency-Key, canonical plugins, and a narrow run body", async () => {
    const harness = createCoreHarness();
    const unauthenticated = await harness.core.fetch(
      new Request("http://shell.test/v1/runs", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": "request-1" },
        body: JSON.stringify(runBody("hello")),
      }),
    );
    expect(unauthenticated.status).toBe(401);
    await expect(unauthenticated.json()).resolves.toMatchObject({ code: "ANIFY_LOGIN_REQUIRED" });

    const missingKey = await harness.core.fetch(
      new Request("http://shell.test/v1/runs", {
        method: "POST",
        headers: { authorization: "Bearer user-1", "content-type": "application/json" },
        body: JSON.stringify(runBody("hello")),
      }),
    );
    expect(missingKey.status).toBe(400);
    await expect(missingKey.json()).resolves.toEqual({ error: "Idempotency-Key header is required." });

    const alias = await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello", ["GM"])));
    expect(alias.status).toBe(400);
    await expect(alias.json()).resolves.toMatchObject({ error: expect.stringContaining("Invalid plugin") });

    const rejectedOptions = await harness.core.fetch(
      jsonRequest("/v1/runs", { ...runBody("hello"), options: { model: "x" } }),
    );
    expect(rejectedOptions.status).toBe(400);
    await expect(rejectedOptions.json()).resolves.toEqual({ error: "Unknown run field 'options'." });
  });

  it("[WORKER-AUTH-001] keeps the runs of one player out of reach of another", async () => {
    const harness = createCoreHarness();
    harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    for (const request of [
      authedGet("/v1/runs/run-1", "user-2"),
      authedGet("/v1/runs/run-1/events", "user-2"),
      jsonRequest("/v1/runs/run-1/cancel", {}, "user-2"),
    ]) expect((await harness.core.fetch(request)).status).toBe(404);
    expect(await (await harness.core.fetch(authedGet("/v1/messages?threadId=gm%3Aanify-gm%3Adefault", "user-2"))).json())
      .toEqual({ messages: [], nextCursor: null });
    expect((await harness.core.fetch(authedGet("/v1/runs/run-1"))).status).toBe(200);
    await harness.core.fetch(jsonRequest("/v1/runs/run-1/cancel", {}));
    await harness.drain();
  });

  it("requires Firebase auth and purges only the authenticated user's persisted shell data", async () => {
    const harness = createCoreHarness();
    const unauthenticated = await harness.core.fetch(new Request("http://shell.test/v1/user-data", {
      method: "DELETE",
    }));
    expect(unauthenticated.status).toBe(401);

    await harness.send(runBody("user one"), "user-1", "user-one");
    await harness.send(runBody("user two"), "user-2", "user-two");
    expect(harness.snapshots.keys()).toHaveLength(2);

    const response = await harness.core.fetch(authedDelete("/v1/user-data", "user-1"));

    expect(response.status).toBe(204);
    await expect(response.text()).resolves.toBe("");
    expect(harness.registry.getRun("run-1")).toBeNull();
    expect(harness.registry.getEventsAfter("run-1", 0)).toEqual([]);
    expect(harness.registry.listThreads("user-1")).toEqual([]);
    expect(harness.registry.listMessages("user-1", "gm:anify-gm:default", 10).messages).toEqual([]);
    expect(harness.registry.getRun("run-2")).toMatchObject({ uid: "user-2", status: "completed" });
    expect(harness.registry.listThreads("user-2")).toHaveLength(1);
    expect(harness.snapshots.keys()).toHaveLength(1);

    expect((await harness.core.fetch(authedDelete("/v1/user-data", "user-1"))).status).toBe(204);
  });

  it("cancels active runs, blocks new runs, and waits for execution settlement before purging", async () => {
    const harness = createCoreHarness();
    let releaseRun!: () => void;
    const release = new Promise<void>((resolve) => {
      releaseRun = resolve;
    });
    let runAbortObserved = false;
    harness.container.setHandler(
      "/internal/run-stream",
      (_input, init) => new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          init?.signal?.addEventListener("abort", () => {
            runAbortObserved = true;
            void release.then(() => controller.error(new Error("cancelled")));
          });
        },
      })),
    );
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    await vi.waitFor(() => expect(harness.registry.getRun("run-1")?.status).toBe("running"));

    let purgeSettled = false;
    const purge = harness.core.fetch(authedDelete("/v1/user-data"));
    void purge.then(() => {
      purgeSettled = true;
    });
    await vi.waitFor(() => expect(runAbortObserved).toBe(true));

    expect(harness.registry.getRun("run-1")?.status).toBe("cancelled");
    expect(purgeSettled).toBe(false);
    const createWhilePurging = await harness.core.fetch(
      jsonRequest("/v1/runs", runBody("new", ["anify-lynn"]), "user-1", "during-purge"),
    );
    expect(createWhilePurging.status).toBe(409);
    await expect(createWhilePurging.json()).resolves.toMatchObject({
      code: "USER_DATA_PURGE_IN_PROGRESS",
    });

    releaseRun();
    expect((await purge).status).toBe(204);
    await harness.drain();
    expect(harness.registry.getRun("run-1")).toBeNull();
    expect(harness.container.countCalls("/internal/runs/run-1/cancel")).toBe(1);
  });

  it("cancels queued runs without a local controller and ignores their late delivery", async () => {
    const harness = createCoreHarness();
    const queuedRun = baseRun();
    harness.registry.createQueuedRun(queuedRun, userMessage(queuedRun));

    const response = await harness.core.fetch(authedDelete("/v1/user-data"));

    expect(response.status).toBe(204);
    expect(harness.container.countCalls("/internal/runs/run-1/cancel")).toBe(1);
    expect(harness.registry.getRun("run-1")).toBeNull();
    await harness.core.executeQueuedRun("run-1");
    expect(harness.registry.getRun("run-1")).toBeNull();
  });

  it("[CORE-RUN-001] creates a run, persists display-only events, and completes its logical thread", async () => {
    const harness = createCoreHarness();
    const ready = await harness.core.fetch(authedGet("/ready"));
    await expect(ready.json()).resolves.toEqual({
      ok: true,
      availablePlugins: ["anify-gm", "anify-lynn", "anify-thera", "anify-lyra"],
    });
    const response = await harness.send(runBody("hello"));

    expect(response.status).toBe(202);
    const createdBody = await response.json() as Record<string, unknown>;
    expect(createdBody).toMatchObject({
      runId: "run-1",
      status: "queued",
      pluginContext: { key: "anify-gm", plugins: ["anify-gm"] },
      thread: { id: "gm:anify-gm:default", kind: "gm" },
    });
    expect(createdBody.pluginContext).toEqual({ key: "anify-gm", plugins: ["anify-gm"] });
    expect(createdBody.thread).toEqual({ id: "gm:anify-gm:default", kind: "gm" });
    expect(JSON.stringify(createdBody)).not.toContain("user-1");
    expect(JSON.stringify(createdBody)).not.toContain("codexThreadId");
    expect(JSON.stringify(createdBody)).not.toContain("skills");
    expect(harness.registry.getRun("run-1")).toMatchObject({
      status: "completed",
      codexThreadId: "019d0000-0000-7000-8000-000000000001",
      finalResponse: "done",
      engineBearerToken: null,
    });
    expect(harness.registry.getEventsAfter("run-1", 0).map((event) => event.event.type)).toEqual([
      "run.started",
      "message.delta",
      "run.progress",
      "message.completed",
      "run.completed",
    ]);
    const publicRun = await harness.core.fetch(authedGet("/v1/runs/run-1"));
    const publicRunBody = await publicRun.json() as Record<string, unknown>;
    expect(JSON.stringify(publicRunBody)).not.toContain("user-1");
    expect(JSON.stringify(publicRunBody)).not.toContain("codexThreadId");
    expect(JSON.stringify(publicRunBody)).not.toContain("skills");
    expect(JSON.stringify(publicRunBody)).not.toContain("Bearer");
    expect(JSON.stringify(publicRunBody)).not.toContain("ExpiresAt");
    const threads = await harness.core.fetch(authedGet("/v1/threads"));
    await expect(threads.json()).resolves.toEqual({
      threads: [{
        id: "gm:anify-gm:default",
        kind: "gm",
        activeRunId: null,
        activeRunStatus: null,
      }],
    });
  });

  it("replays the same run for the same idempotency request and rejects key reuse", async () => {
    const harness = createCoreHarness();
    const first = await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello"), "user-1", "stable-key"));
    const replay = await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello"), "user-1", "stable-key"));
    const conflict = await harness.send(runBody("different"), "user-1", "stable-key");

    expect(first.status).toBe(202);
    expect(replay.status).toBe(202);
    await expect(replay.json()).resolves.toMatchObject({ runId: "run-1" });
    expect(conflict.status).toBe(409);
    await expect(conflict.json()).resolves.toMatchObject({
      code: "IDEMPOTENCY_KEY_REUSED",
      runId: "run-1",
    });
    expect(harness.container.countCalls("/internal/run-stream")).toBe(1);
  });

  it("[CORE-RUN-003] returns the active fixed-thread run so another client can subscribe", async () => {
    const harness = createCoreHarness();
    harness.container.openRunStream();

    const first = await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello", ["anify-lynn"]), "user-1", "one"));
    const second = await harness.core.fetch(jsonRequest("/v1/runs", runBody("again", ["anify-lynn"]), "user-1", "two"));

    expect(first.status).toBe(202);
    expect(second.status).toBe(409);
    await expect(second.json()).resolves.toMatchObject({
      code: "THREAD_RUN_ACTIVE",
      runId: "run-1",
      thread: { id: "character:anify-lynn" },
    });
    const threads = await harness.core.fetch(authedGet("/v1/threads?kind=character"));
    await expect(threads.json()).resolves.toMatchObject({
      threads: [{
        id: "character:anify-lynn",
        activeRunId: "run-1",
        activeRunStatus: expect.stringMatching(/queued|running/u),
      }],
    });
    await harness.core.fetch(jsonRequest("/v1/runs/run-1/cancel", {}, "user-1", "cancel"));
    await harness.drain();
  });

  it("reuses an active new-GM opening before allocating another thread, scoped by plugin context", async () => {
    const harness = createCoreHarness({ maxConcurrency: 3 });
    harness.container.openRunStream();

    const lynn = { ...runBody("start", ["anify-gm", "anify-lynn"]), thread: { mode: "new" } };
    const remount = { ...runBody("start again", ["anify-lynn", "anify-gm"]), thread: { mode: "new" } };
    const lyra = { ...runBody("start", ["anify-gm", "anify-lyra"]), thread: { mode: "new" } };
    const first = await harness.core.fetch(jsonRequest("/v1/runs", lynn, "user-1", "opening-1"));
    const duplicate = await harness.core.fetch(jsonRequest("/v1/runs", remount, "user-1", "opening-2"));
    const otherContext = await harness.core.fetch(jsonRequest("/v1/runs", lyra, "user-1", "opening-3"));

    expect(first.status).toBe(202);
    expect(duplicate.status).toBe(409);
    await expect(duplicate.json()).resolves.toMatchObject({ code: "THREAD_RUN_ACTIVE", runId: "run-2" });
    expect(otherContext.status).toBe(202);
    expect(harness.container.countCalls("/internal/run-stream")).toBe(2);

    const otherRun = await otherContext.json() as { runId: string };
    await harness.core.fetch(jsonRequest("/v1/runs/run-2/cancel", {}, "user-1", "cancel-1"));
    await harness.core.fetch(jsonRequest(`/v1/runs/${otherRun.runId}/cancel`, {}, "user-1", "cancel-2"));
    await harness.drain();
  });

  it("[CORE-MODE-001] [CORE-RUN-005] keeps character contexts fixed and supports new/resumed GM threads", async () => {
    const character = createCoreHarness();
    const characterRun = await character.send(runBody("hello", ["anify-lyra", "anify-lynn"]));
    expect(characterRun.status).toBe(202);
    expect(character.container.runPayloads()[0]).toMatchObject({
      thread: { id: "character:anify-lynn+anify-lyra", kind: "character" },
    });
    const invalid = await character.core.fetch(
      jsonRequest("/v1/runs", {
        ...runBody("new", ["anify-lynn"]),
        thread: { mode: "new" },
      }),
    );
    expect(invalid.status).toBe(400);

    const gm = createCoreHarness();
    const created = await gm.send({ ...runBody("start"), thread: { mode: "new" } });
    const createdBody = await created.json() as { thread: { id: string } };
    expect(createdBody.thread.id).toBe("gm:run-1");
    const resumed = await gm.send({ ...runBody("continue"), thread: { id: createdBody.thread.id } });
    expect(resumed.status).toBe(202);
    expect(gm.container.runPayloads()[1]).toMatchObject({
      codexThreadId: "019d0000-0000-7000-8000-000000000001",
    });

    const restored = createCoreHarness();
    const restoredRun = await restored.send({ ...runBody("restore"), thread: { id: "gm:engine-save-thread" } });
    expect(restoredRun.status).toBe(202);
    await expect(restoredRun.json()).resolves.toMatchObject({
      thread: { id: "gm:engine-save-thread" },
    });
    expect(restored.container.runPayloads()[0]).toMatchObject({
      codexThreadId: null,
      thread: { id: "gm:engine-save-thread" },
    });
  });

  it("[CORE-RUN-006] cancels, fails, and times out with public terminal events", async () => {
    const cancelled = createCoreHarness();
    cancelled.container.openRunStream();
    await cancelled.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    const cancelResponse = await cancelled.core.fetch(jsonRequest("/v1/runs/run-1/cancel", {}));
    await cancelled.drain();
    expect(cancelResponse.status).toBe(200);
    expect(cancelled.registry.getEventsAfter("run-1", 0).at(-1)?.event.type).toBe("run.cancelled");

    const failed = createCoreHarness();
    failed.container.runResponseStatus = 503;
    await failed.send(runBody("hello"));
    expect(failed.registry.getRun("run-1")).toMatchObject({ status: "failed" });
    expect(failed.registry.getEventsAfter("run-1", 0).at(-1)?.event.type).toBe("run.failed");

    const timedOut = createCoreHarness({ queueExecutionTimeoutMs: 5 });
    timedOut.container.openRunStream();
    await timedOut.send(runBody("hello"));
    expect(timedOut.registry.getRun("run-1")).toMatchObject({
      status: "failed",
      error: "RUN_TIMEOUT",
    });

    const runnerTimedOut = createCoreHarness();
    runnerTimedOut.container.runEvents = [{
      type: "turn.failed",
      error: { message: "RUN_TIMEOUT" },
    } as ThreadEvent];
    await runnerTimedOut.send(runBody("hello"));
    expect(runnerTimedOut.registry.getRun("run-1")).toMatchObject({
      status: "failed",
      error: "RUN_TIMEOUT",
    });

    const providerUnavailable = createCoreHarness();
    providerUnavailable.container.runEvents = [{
      type: "turn.failed",
      error: { message: "RUN_PROVIDER_UNAVAILABLE" },
    } as ThreadEvent];
    await providerUnavailable.send(runBody("hello"));
    expect(providerUnavailable.registry.getRun("run-1")).toMatchObject({
      status: "failed",
      error: "RUN_PROVIDER_UNAVAILABLE",
    });
  });

  it.each([
    ['502 upstream unavailable: model reported an error: code="overloaded"'],
    ['502 upstream unavailable: model stream ended early: finish_reason="", done=true'],
    ["502 upstream unavailable: model returned an incomplete tool call: missing=id"],
    ["502 upstream unavailable: model stream was malformed: length=5"],
  ])("logs why a run failed without telling the player or the save: %s", async (reason) => {
    const loggedErrors = captureErrors();
    const harness = createCoreHarness();
    harness.container.runEvents = [
      { type: "turn.failed", error: { message: "RUN_PROVIDER_UNAVAILABLE", reason } },
      { type: "turn.failed", error: { message: "RUN_PROVIDER_UNAVAILABLE", reason: "Codex stopped" } },
    ] as ThreadEvent[];
    await harness.send(runBody("hello"));
    expect(loggedErrors()).toEqual([{ code: "CODEX_RUN_FAILED", runId: "run-1", failureCode: "RUN_PROVIDER_UNAVAILABLE", reason }]);
    const run = harness.registry.getRun("run-1");
    expect(run).toMatchObject({ status: "failed", error: "RUN_PROVIDER_UNAVAILABLE" });
    expect(harness.registry.getEventsAfter("run-1", 0).at(-1)?.event).toEqual({
      type: "run.failed",
      data: { version: 1, runId: "run-1", status: "failed", error: "RUN_PROVIDER_UNAVAILABLE", completedAt: run?.completedAt },
    });
    const seen = await (await harness.core.fetch(authedGet("/v1/runs/run-1/events"))).text();
    expect(JSON.stringify([run, harness.registry.getEventsAfter("run-1", 0)]) + seen).not.toContain(reason.slice(4, 24));
  });

  it("[CORE-RUN-004] enforces per-user shard concurrency capacity", async () => {
    const harness = createCoreHarness({ maxConcurrency: 1 });
    const active = baseRun({ status: "running", engineBearerToken: "firebase-token" });
    harness.registry.createQueuedRun(active, {
      id: "user:run-1",
      uid: active.uid,
      runId: active.runId,
      threadId: active.thread.id,
      role: "user",
      content: active.input,
      createdAt: active.createdAt,
    });

    const response = await harness.core.fetch(
      jsonRequest("/v1/runs", runBody("hello", ["anify-lynn"]), "user-1", "capacity"),
    );

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toMatchObject({ code: "RUN_CAPACITY_REACHED" });
  });

  it("re-enqueues a persisted run only through an idempotent replay after producer failure", async () => {
    const harness = createCoreHarness();
    harness.failNextEnqueues();
    const first = await harness.core.fetch(
      jsonRequest("/v1/runs", runBody("hello"), "user-1", "enqueue-retry"),
    );
    expect(first.status).toBe(503);
    await expect(first.json()).resolves.toMatchObject({ code: "RUN_ENQUEUE_FAILED", runId: "run-1" });
    expect(harness.registry.getRun("run-1")).toMatchObject({ status: "queued", enqueuedAt: null });

    const replay = await harness.core.fetch(
      jsonRequest("/v1/runs", runBody("hello"), "user-1", "enqueue-retry"),
    );
    expect(replay.status).toBe(202);
    await harness.drain();
    expect(harness.container.countCalls("/internal/run-stream")).toBe(1);
    expect(harness.registry.getRun("run-1")?.status).toBe("completed");
  });

  it("republishes a still-queued run on idempotent replay after Queue delivery exhaustion", async () => {
    const harness = createCoreHarness();
    const queued = baseRun({
      idempotencyKey: "stale-queued-run",
      idempotencyFingerprint: JSON.stringify({ input: "hello", pluginKey: "anify-gm", thread: null, nsfwEnabled: false, debug: false }),
      enqueuedAt: "2026-07-10T00:00:00.000Z",
    });
    harness.registry.createQueuedRun(queued, userMessage(queued));

    const replay = await harness.core.fetch(
      jsonRequest("/v1/runs", runBody("hello"), "user-1", "stale-queued-run"),
    );
    expect(replay.status).toBe(202);
    expect(harness.queued).toEqual([{
      version: 1,
      shard: `user-${"a".repeat(64)}`,
      runId: "run-1",
    }]);
    await harness.drain();
    expect(harness.registry.getRun("run-1")?.status).toBe("completed");
  });

  it("no-ops duplicate Queue deliveries and interrupts a stale running record", async () => {
    const harness = createCoreHarness();
    await harness.send(runBody("hello"));
    await harness.core.executeQueuedRun("run-1");
    expect(harness.container.countCalls("/internal/run-stream")).toBe(1);

    const stale = createCoreHarness();
    const running = baseRun({ status: "running" });
    stale.registry.createQueuedRun(running, userMessage(running));
    await stale.core.executeQueuedRun(running.runId);
    expect(stale.registry.getRun(running.runId)).toMatchObject({
      status: "failed",
      error: "RUN_INTERRUPTED",
      engineBearerToken: null,
    });
    expect(stale.container.countCalls("/internal/run-stream")).toBe(0);
  });

  it("terminalizes exhausted queued and stale-running deliveries without killing a live controller", async () => {
    const queued = createCoreHarness();
    const queuedRun = baseRun();
    queued.registry.createQueuedRun(queuedRun, userMessage(queuedRun));
    await queued.core.failExhaustedRun(queuedRun.runId);
    expect(queued.registry.getRun(queuedRun.runId)).toMatchObject({
      status: "failed",
      error: "RUN_QUEUE_EXHAUSTED",
      engineBearerToken: null,
      engineBearerExpiresAt: null,
    });

    const stale = createCoreHarness();
    const staleRun = baseRun({ status: "running" });
    stale.registry.createQueuedRun(staleRun, userMessage(staleRun));
    await stale.core.failExhaustedRun(staleRun.runId);
    expect(stale.registry.getRun(staleRun.runId)).toMatchObject({
      status: "failed",
      error: "RUN_QUEUE_EXHAUSTED",
    });

    const live = createCoreHarness();
    live.container.openRunStream();
    await live.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    await vi.waitFor(() => expect(live.registry.getRun("run-1")?.status).toBe("running"));
    await live.core.failExhaustedRun("run-1");
    expect(live.registry.getRun("run-1")?.status).toBe("running");
    await live.core.fetch(jsonRequest("/v1/runs/run-1/cancel", {}));
    await live.drain();
  });

  it("fails closed when a resumable Codex thread has no committed snapshot", async () => {
    const harness = createCoreHarness();
    const seeded = baseRun({
      codexThreadId: "019d0000-0000-7000-8000-000000000001",
      thread: {
        ...baseRun().thread,
        codexThreadId: "019d0000-0000-7000-8000-000000000001",
        sessionSnapshot: null,
      },
    });
    harness.registry.createQueuedRun(seeded, userMessage(seeded));
    await harness.core.executeQueuedRun(seeded.runId);
    expect(harness.registry.getRun(seeded.runId)).toMatchObject({
      status: "failed",
      error: "SESSION_SNAPSHOT_MISSING",
      thread: { sessionSnapshot: null },
    });
  });

  it("uploads container snapshot streams without calling unsupported inter-stream pipeTo", async () => {
    class TestFixedLengthStream {
      readonly readable: ReadableStream;
      readonly writable: WritableStream;

      constructor(_length: number) {
        const stream = new TransformStream();
        this.readable = stream.readable;
        this.writable = stream.writable;
      }
    }
    vi.stubGlobal("FixedLengthStream", TestFixedLengthStream);
    const harness = createCoreHarness();
    harness.container.setHandler("/internal/sessions/export", async (input, init) => {
      harness.container.resetHandler("/internal/sessions/export");
      const response = await harness.container.fetch(input, init);
      Object.defineProperty(response.body, "pipeTo", {
        value: () => { throw new Error("Inter-TransformStream ReadableStream.pipeTo() is not implemented."); },
      });
      return response;
    });
    try {
      await harness.send(runBody("hello"));
      expect(harness.registry.getRun("run-1")).toMatchObject({ status: "completed" });
      expect(harness.snapshots.keys()).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("fails closed when the committed R2 snapshot object is missing", async () => {
    const harness = createCoreHarness();
    await harness.send(runBody("first", ["anify-lynn"]));
    await harness.snapshots.delete(harness.snapshots.keys());

    await harness.send(runBody("second", ["anify-lynn"]));

    expect(harness.registry.getRun("run-2")).toMatchObject({
      status: "failed",
      error: "SESSION_SNAPSHOT_UNAVAILABLE",
    });
    expect(harness.container.countCalls("/internal/run-stream")).toBe(1);
  });

  it("rejects tampered R2 snapshot metadata before resuming Codex", async () => {
    const harness = createCoreHarness();
    await harness.send(runBody("first", ["anify-lynn"]));
    const [key] = harness.snapshots.keys();
    if (!key) throw new Error("Expected the first turn to create a snapshot.");
    harness.snapshots.tamperMetadata(key, { sha256: "b".repeat(64) });

    await harness.send(runBody("second", ["anify-lynn"]));

    expect(harness.registry.getRun("run-2")).toMatchObject({
      status: "failed",
      error: "SESSION_SNAPSHOT_INVALID",
    });
    expect(harness.container.countCalls("/internal/run-stream")).toBe(1);
  });

  it("completes a turn whose session cannot be stored and resumes the last stored session", async () => {
    const harness = createCoreHarness();
    const send = async (input: string) => {
      await harness.send(runBody(input, ["anify-lynn"]));
    };
    const refuse = () => harness.container.setHandler("/internal/sessions/export", () => Response.json({ error: "private" }, { status: 422 }));
    const loggedErrors = captureErrors();

    refuse();
    await send("first");
    const first = harness.registry.getRun("run-1")!;
    expect(first).toMatchObject({ status: "completed", error: null, codexThreadId: null, thread: { codexThreadId: null, sessionSnapshot: null } });
    expect(harness.registry.listMessages(first.uid, first.thread.id, 10).messages.map(({ role }) => role)).toEqual(["user", "assistant"]);

    harness.container.resetHandler("/internal/sessions/export");
    await send("second");
    const stored = harness.registry.getRun("run-2")!.thread;
    expect(stored.sessionSnapshot).not.toBeNull();

    refuse();
    await send("third");
    expect(harness.registry.getRun("run-3")).toMatchObject({
      status: "completed",
      thread: { codexThreadId: stored.codexThreadId, sessionSnapshot: stored.sessionSnapshot },
    });
    expect(harness.snapshots.keys()).toEqual([stored.sessionSnapshot!.objectKey]);
    expect(loggedErrors()).toEqual(["run-1", "run-3"].map((runId) => ({ code: "SESSION_SNAPSHOT_NOT_STORED", runId, failureCode: "SESSION_SNAPSHOT_INVALID" })));
  });

  it("lets cancellation win after R2 PUT and before the atomic DB commit", async () => {
    const harness = createCoreHarness();
    const originalPut = harness.snapshots.put.bind(harness.snapshots);
    let uploaded: (() => void) | undefined;
    let release: (() => void) | undefined;
    const uploadReached = new Promise<void>((resolve) => { uploaded = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    vi.spyOn(harness.snapshots, "put").mockImplementation(async (...args) => {
      const result = await originalPut(...args);
      uploaded?.();
      await gate;
      return result;
    });

    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    await uploadReached;
    await harness.core.fetch(jsonRequest("/v1/runs/run-1/cancel", {}));
    release?.();
    await harness.drain();
    expect(harness.registry.getRun("run-1")).toMatchObject({
      status: "cancelled",
      engineBearerToken: null,
      thread: { sessionSnapshot: null },
    });
    expect(harness.snapshots.keys()).toEqual([]);
  });

  it("keeps the old pointer unchanged when R2 succeeds but the DB completion commit crashes", async () => {
    const harness = createCoreHarness();
    vi.spyOn(harness.registry, "completeRun").mockImplementationOnce(() => {
      throw new Error("simulated DB crash");
    });
    await harness.send(runBody("hello"));

    expect(harness.registry.getRun("run-1")).toMatchObject({
      status: "failed",
      error: "RUN_EXECUTION_FAILED",
      thread: { sessionSnapshot: null },
    });
    expect(harness.snapshots.keys()).toHaveLength(1);
  });

  it("rejects inputs above the strict UTF-8 byte cap", async () => {
    const harness = createCoreHarness();
    const response = await harness.core.fetch(jsonRequest("/v1/runs", runBody("界".repeat(11_000))));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining("32768") });
    expect(harness.queued).toEqual([]);
  });

  it("rejects chunked run JSON above 64 KiB even when Content-Length lies", async () => {
    const harness = createCoreHarness();
    const oversizedJson = JSON.stringify(runBody("x".repeat(70 * 1024)));
    const midpoint = Math.floor(oversizedJson.length / 2);
    const chunked = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(oversizedJson.slice(0, midpoint)));
        controller.enqueue(new TextEncoder().encode(oversizedJson.slice(midpoint)));
        controller.close();
      },
    });
    const request = new Request("http://shell.test/v1/runs", {
      method: "POST",
      headers: {
        authorization: "Bearer user-1",
        "content-type": "application/json",
        "content-length": "1",
        "idempotency-key": "oversized-chunked",
      },
      body: chunked,
      duplex: "half",
    } as RequestInit & { duplex: "half" });

    const response = await harness.core.fetch(request);
    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toEqual({
      error: "Request body is too large.",
      code: "REQUEST_BODY_TOO_LARGE",
    });
    expect(harness.queued).toEqual([]);
  });

  it("paginates chronological conversation messages by logical thread", async () => {
    const harness = createCoreHarness();
    await harness.send(runBody("first", ["anify-lynn"]));
    await harness.send(runBody("second", ["anify-lynn"]));

    const latest = await harness.core.fetch(
      authedGet("/v1/messages?threadId=character%3Aanify-lynn&limit=2"),
    );
    expect(latest.status).toBe(200);
    const latestPage = await latest.json() as {
      messages: Array<{ role: string; content: string }>;
      nextCursor: string | null;
    };
    expect(latestPage.messages).toEqual([
      expect.objectContaining({ role: "user", content: "second" }),
      expect.objectContaining({ role: "assistant", content: "done" }),
    ]);
    expect(latestPage.nextCursor).not.toBeNull();

    const older = await harness.core.fetch(
      authedGet(`/v1/messages?threadId=character%3Aanify-lynn&limit=2&cursor=${latestPage.nextCursor}`),
    );
    await expect(older.json()).resolves.toMatchObject({
      messages: [
        { role: "user", content: "first" },
        { role: "assistant", content: "done" },
      ],
      nextCursor: null,
    });
  });

  it("returns an empty history page before a logical thread is created", async () => {
    const harness = createCoreHarness();
    const response = await harness.core.fetch(
      authedGet("/v1/messages?threadId=character%3Aanify-lynn"),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ messages: [], nextCursor: null });
  });
});

describe("CodexShellCore public SSE", () => {
  it("[CORE-SSE-001] replays after Last-Event-ID without exposing SDK reasoning, tools, or raw events", async () => {
    const harness = createCoreHarness();
    await harness.send(runBody("hello"));

    const response = await harness.core.fetch(
      authedGet("/v1/runs/run-1/events", "user-1", { "last-event-id": "1" }),
    );
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(text).not.toContain("id: 1\n");
    expect(text).toContain("id: 2\n");
    expect(text).toContain("id: 3\n");
    expect(text).toContain("event: message.completed");
    expect(text).toContain("event: run.completed");
    expect(text).not.toContain("item.updated");
    expect(text).not.toContain("reasoning");
    expect(text).not.toContain("usage");
  });

  it("[CORE-SSE-002] exposes only the final assistant message after the Codex turn completes", async () => {
    const harness = createCoreHarness();
    const stream = harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    const response = await harness.core.fetch(authedGet("/v1/runs/run-1/events"));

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

  it("drops a slow subscriber above 256 KiB pending output while GET still recovers terminal state", async () => {
    const harness = createCoreHarness();
    const stream = harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    const slow = await harness.core.fetch(authedGet("/v1/runs/run-1/events"));
    const chunk = "x".repeat(2048);
    let text = "";
    stream.emit({ type: "thread.started", thread_id: "thread-slow" });
    for (let index = 0; index < 128; index += 1) {
      text += chunk;
      stream.emit(agentEvent("item.updated", text));
    }
    stream.emit(agentEvent("item.completed", text), completedTurn());
    stream.close();
    await harness.drain();

    await slow.text().catch(() => "slow subscriber closed");
    const terminal = await harness.core.fetch(authedGet("/v1/runs/run-1"));
    expect(terminal.status).toBe(200);
    await expect(terminal.json()).resolves.toMatchObject({
      status: "completed",
      finalResponse: text,
    });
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

/** Silences console.error and returns the lines written since then. */
function captureErrors() {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  return () => {
    const lines = log.mock.calls.map(([line]) => JSON.parse(line as string));
    log.mockRestore();
    return lines;
  };
}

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
