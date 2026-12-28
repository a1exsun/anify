import type { ThreadEvent } from "@openai/codex-sdk";
import { describe, expect, it, vi } from "vitest";
import { authedDelete, authedGet, captureErrors, createCoreHarness, defaultRunEvents, jsonRequest, runBody } from "../helpers/coreHarness.js";
import { baseRun, userMessage } from "../helpers/registry.js";

/** A character that somebody tries out in Studio. */
const TRIAL = `draft-${"Ab_-".repeat(8)}-12`;

describe("CodexShellCore resource API", () => {
  it.each((["nsfwEnabled", "debug", "ownModel"] as const).flatMap((mode) => [undefined, false, true].map((value) => [mode, value] as const)))("persists %s=%s through the queue without changing visible input", async (mode, value) => {
    const harness = createCoreHarness();
    const body = { ...runBody("hello"), [mode]: value };
    expect((await harness.send(body, "user-1", "mode-retry")).status).toBe(202);
    expect(harness.registry.getRun("run-1")?.[mode]).toBe(value ?? false);
    expect((await harness.send(body, "user-1", "mode-retry")).status).toBe(202);
    expect(harness.container.runPayloads()).toMatchObject([{ input: "hello", nsfwEnabled: false, debug: false, ownModel: false, [mode]: value ?? false }]);
    expect(harness.registry.listMessages("user-1", "gm:default", 10).messages[0]?.content).toBe("hello");
    const changed = await harness.core.fetch(jsonRequest("/v1/runs", {
      ...body, [mode]: !(value ?? false),
    }, "user-1", "mode-retry"));
    expect(changed.status).toBe(409);
    expect(await changed.json()).toMatchObject({ code: "IDEMPOTENCY_KEY_REUSED" });
    expect(harness.container.runPayloads()).toHaveLength(1);
  });

  it.each(["nsfwEnabled", "debug", "ownModel"].flatMap((mode) => [null, "true", 1, {}, []].map((value) => [mode, value] as const)))("rejects an invalid %s: %j", async (mode, value) => {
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
    await harness.send(runBody("baseline", ["lynn"]));
    harness.container.setHandler(path, () => Response.json({ error: "private" }, { status: 503 }));
    const loggedErrors = captureErrors();
    await harness.send(runBody("hello", ["lynn"]));
    expect(harness.registry.getRun("run-2")).toMatchObject({ status: "failed", error: failureCode });
    expect(loggedErrors()).toEqual([{ code: "CODEX_RUN_FAILED", runId: "run-2", failureCode, status: 503 }]);
  });

  it("ends active executions when the container stops while retaining the last successful snapshot", async () => {
    const harness = createCoreHarness();
    await harness.send(runBody("baseline", ["lynn"]));
    const baseline = structuredClone(harness.registry.getRun("run-1")!.thread);
    const savedObjects = harness.snapshots.keys();
    harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("interrupt", ["lynn"])));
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
    await harness.send(runBody("retry", ["lynn"]));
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

  it("requires Firebase auth, Idempotency-Key and a narrow run body", async () => {
    const harness = createCoreHarness();
    const post = (headers: Record<string, string>) => harness.core.fetch(new Request("http://shell.test/v1/runs", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(runBody("hello")),
    }));
    const unauthenticated = await post({ "idempotency-key": "request-1" });
    expect(unauthenticated.status).toBe(401);
    await expect(unauthenticated.json()).resolves.toMatchObject({ code: "ANIFY_LOGIN_REQUIRED", loginUrl: "https://web.test/login" });

    for (const [response, reason] of [
      [await post({ authorization: "Bearer user-1" }), "Idempotency-Key"],
      [await harness.send({ ...runBody("hello"), options: { model: "x" } }), "options"],
    ] as const) {
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ error: expect.stringContaining(reason) });
    }
    expect(harness.queued).toEqual([]);
  });

  it("does not forward the internal paths of the container", async () => {
    const harness = createCoreHarness();
    expect((await harness.core.fetch(authedGet("/internal/ready"))).status).toBe(404);
    expect(harness.container.calls).toEqual([]);
  });

  it("keeps the runs of one player out of reach of another", async () => {
    const harness = createCoreHarness();
    harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    for (const request of [
      authedGet("/v1/runs/run-1", "user-2"),
      authedGet("/v1/runs/run-1/events", "user-2"),
      jsonRequest("/v1/runs/run-1/cancel", {}, "user-2"),
    ]) expect((await harness.core.fetch(request)).status).toBe(404);
    expect(await (await harness.core.fetch(authedGet("/v1/messages?threadId=gm%3Adefault", "user-2"))).json())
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
    expect(harness.registry.getThread("user-1", "gm:default")).toBeNull();
    expect(harness.registry.listMessages("user-1", "gm:default", 10).messages).toEqual([]);
    expect(harness.registry.getRun("run-2")).toMatchObject({ uid: "user-2", status: "completed" });
    expect(harness.registry.getThread("user-2", "gm:default")).not.toBeNull();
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
      jsonRequest("/v1/runs", runBody("new", ["lynn"]), "user-1", "during-purge"),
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

  it("lets the player start again after a purge, and purge again", async () => {
    const harness = createCoreHarness();
    for (const key of ["first", "second"]) {
      expect((await harness.send(runBody("hello"), "user-1", key)).status).toBe(202);
      expect(harness.registry.getThread("user-1", "gm:default")).not.toBeNull();
      expect((await harness.core.fetch(authedDelete("/v1/user-data"))).status).toBe(204);
      expect(harness.registry.getThread("user-1", "gm:default")).toBeNull();
      expect(harness.snapshots.keys()).toEqual([]);
    }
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

  it("creates a run, persists display-only events, and completes its logical thread", async () => {
    const harness = createCoreHarness();
    const answer = Response.json({ ok: true });
    harness.container.setHandler("/internal/ready", () => answer);
    const ready = await harness.core.fetch(authedGet("/ready"));
    await expect(ready.json()).resolves.toEqual({ ok: true });
    expect(answer.bodyUsed).toBe(true);
    harness.container.resetHandler("/internal/ready");
    const response = await harness.send(runBody("hello"));

    expect(response.status).toBe(202);
    // Exact bodies: they must not carry the uid, the Codex thread, or the token.
    const shown = { runId: "run-1", gm: true, characters: [], thread: { id: "gm:default", kind: "gm" } };
    expect(await response.json()).toEqual({ ...shown, status: "queued" });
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
    expect(await publicRun.json()).toEqual({
      ...shown, status: "completed", finalResponse: "done", error: null,
      createdAt: expect.any(String), updatedAt: expect.any(String), completedAt: expect.any(String),
    });
  });

  it("returns the active fixed-thread run so another client can subscribe", async () => {
    const harness = createCoreHarness();
    harness.container.openRunStream();

    const first = await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello", ["lynn"]), "user-1", "one"));
    const second = await harness.core.fetch(jsonRequest("/v1/runs", runBody("again", ["lynn"]), "user-1", "two"));

    expect(first.status).toBe(202);
    expect(second.status).toBe(409);
    await expect(second.json()).resolves.toMatchObject({
      code: "THREAD_RUN_ACTIVE",
      runId: "run-1",
      thread: { id: "character:lynn" },
    });
    await harness.core.fetch(jsonRequest("/v1/runs/run-1/cancel", {}, "user-1", "cancel"));
    await harness.drain();
  });

  it("reuses an active new-GM opening before allocating another thread, for the same characters", async () => {
    const harness = createCoreHarness({ maxConcurrency: 3 });
    harness.container.openRunStream();

    const lynn = { ...runBody("start", ["lynn"], true), thread: { mode: "new" } };
    const remount = { ...runBody("start again", ["lynn"], true), thread: { mode: "new" } };
    const lyra = { ...runBody("start", ["lyra"], true), thread: { mode: "new" } };
    const first = await harness.core.fetch(jsonRequest("/v1/runs", lynn, "user-1", "opening-1"));
    const duplicate = await harness.core.fetch(jsonRequest("/v1/runs", remount, "user-1", "opening-2"));
    const otherContext = await harness.core.fetch(jsonRequest("/v1/runs", lyra, "user-1", "opening-3"));

    expect(first.status).toBe(202);
    expect(duplicate.status).toBe(409);
    await expect(duplicate.json()).resolves.toMatchObject({ code: "THREAD_RUN_ACTIVE", runId: "run-2" });
    expect(otherContext.status).toBe(202);
    await vi.waitFor(() => expect(harness.container.countCalls("/internal/run-stream")).toBe(2));

    const otherRun = await otherContext.json() as { runId: string };
    await harness.core.fetch(jsonRequest("/v1/runs/run-2/cancel", {}, "user-1", "cancel-1"));
    await harness.core.fetch(jsonRequest(`/v1/runs/${otherRun.runId}/cancel`, {}, "user-1", "cancel-2"));
    await harness.drain();
  });

  it("keeps character contexts fixed and supports new/resumed GM threads", async () => {
    const character = createCoreHarness();
    const characterRun = await character.send(runBody("hello", ["lyra", "lynn"]));
    expect(characterRun.status).toBe(202);
    expect(character.container.runPayloads()[0]).toMatchObject({
      thread: { id: "character:lynn+lyra", kind: "character" },
    });
    const invalid = await character.core.fetch(
      jsonRequest("/v1/runs", {
        ...runBody("new", ["lynn"]),
        thread: { mode: "new" },
      }),
    );
    expect(invalid.status).toBe(400);

    // The same character has another conversation in the adventure of each world, and only the ID of a world can name one.
    const trial = `draft-${"Ab-_".repeat(8)}-3`;
    const adventures = createCoreHarness();
    for (const [id, status] of [["character:lynn", 202], ["character:lynn:lantern-bay", 202], [`character:lynn:${trial}`, 202], ["character:lyra:lantern-bay", 400],
      ["character:lynn:", 400], ["character:lynn:A.b", 400], ["character:lynn:draft-1", 400], ["character:lynn:a1:b1", 400]] as const) {
      expect((await adventures.send({ ...runBody("hello", ["lynn"]), thread: { id } })).status, id).toBe(status);
      await adventures.drain();
    }
    expect((adventures.container.runPayloads() as { codexThreadId: string | null; thread: { id: string } }[]).map(({ codexThreadId, thread }) => [thread.id, codexThreadId]))
      .toEqual([["character:lynn", null], ["character:lynn:lantern-bay", null], [`character:lynn:${trial}`, null]]);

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

  it("refuses a request that does not say who speaks, and characters nobody has, before a run exists", async () => {
    const harness = createCoreHarness();
    const refusal = async (cast: object) => {
      const response = await harness.send({ input: "hello", ...cast });
      return [response.status, (await response.json() as { code?: string }).code];
    };
    for (const cast of [{}, { gm: true }, { characters: ["ada"] }, { gm: "yes", characters: [] }, { gm: false, characters: [] }, { gm: true, characters: "ada" },
      ...["a", "Ada", "ada_b", "ada+bo", "../ada", "a".repeat(41), 7].map((id) => ({ gm: false, characters: [id] })),
      { gm: false, characters: ["ada", "ada"] }, { gm: false, characters: Array.from({ length: 9 }, (_, index) => `ada-${index}`) },
      { gm: true, characters: [TRIAL] }, { gm: false, characters: ["ada", TRIAL] }, { gm: false, characters: ["draft-ada"] }, { gm: false, characters: [`${TRIAL}x`] },
      { gm: true, characters: [], plugins: ["anify-gm"] }]) expect(await refusal(cast), JSON.stringify(cast)).toEqual([400, undefined]);
    expect(await refusal({ gm: false, characters: ["ada", "nobody"] })).toEqual([404, "CHARACTER_NOT_FOUND"]);
    expect(harness.queued).toEqual([]);
  });

  it("lets a player try a character out, and never for adults only", async () => {
    const harness = createCoreHarness();
    expect((await harness.send({ ...runBody("hello", [TRIAL]), nsfwEnabled: true })).status).toBe(202);
    expect(harness.container.runPayloads()).toMatchObject([{ nsfwEnabled: false, thread: { characters: [TRIAL] } }]);
  });

  it("goes on with an adventure whose party changed or holds somebody who is not published", async () => {
    const harness = createCoreHarness();
    const thread = { id: "gm:save-1" };
    for (const characters of [["lynn"], ["nobody", "thera"], []]) {
      expect((await harness.send({ ...runBody("hello", characters, true), thread })).status).toBe(202);
      await harness.drain();
    }
    const runs = harness.container.runPayloads() as { codexThreadId: string | null; thread: { id: string; characters: string[] } }[];
    expect(runs.map((run) => [run.thread.id, run.thread.characters])).toEqual([["gm:save-1", ["lynn"]], ["gm:save-1", ["nobody", "thera"]], ["gm:save-1", []]]);
    expect(runs.map(({ codexThreadId }) => codexThreadId !== null)).toEqual([false, true, true]);
    expect((await harness.send({ ...runBody("hello"), thread: { id: "character:lynn" } })).status).toBe(400);
  });

  it("cancels for the player even when the container does not answer", async () => {
    const harness = createCoreHarness();
    const stream = harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    await stream.started;
    harness.container.setHandler("/internal/runs/run-1/cancel", () => { throw new Error("container is gone"); });
    const response = await harness.core.fetch(jsonRequest("/v1/runs/run-1/cancel", {}));
    await harness.drain();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ status: "cancelled" });
    expect(harness.container.countCalls("/internal/runs/run-1/cancel")).toBe(1);
  });

  it("calls a run timed out when the queue or the runner reaches its limit", async () => {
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
  });

  it("logs why a run failed without telling the player or the save", async () => {
    const reason = '502 upstream unavailable: model reported an error: code="overloaded"';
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
    expect(JSON.stringify([run, harness.registry.getEventsAfter("run-1", 0)]) + seen).not.toContain("upstream unavailable");
  });

  it("enforces per-user shard concurrency capacity", async () => {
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
      jsonRequest("/v1/runs", runBody("hello", ["lynn"]), "user-1", "capacity"),
    );

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toMatchObject({ code: "RUN_CAPACITY_REACHED" });
  });

  it("keeps nothing of a run that did not reach the queue, and runs the same request when it is sent again", async () => {
    const harness = createCoreHarness({ maxConcurrency: 1 });
    harness.failNextEnqueues();
    const failed = await harness.send(runBody("hello", ["lynn"]), "user-1", "opening");
    expect(failed.status).toBe(503);
    await expect(failed.json()).resolves.toEqual({ error: "Run enqueue failed.", code: "RUN_ENQUEUE_FAILED" });
    expect(harness.registry.listActiveRuns("user-1")).toEqual([]);
    expect(harness.registry.getThread("user-1", "character:lynn")).toBeNull();
    expect(harness.registry.listMessages("user-1", "character:lynn", 10).messages).toEqual([]);

    expect((await harness.send(runBody("hi", ["lyra"]), "user-1", "other")).status).toBe(202);
    const again = await harness.send(runBody("hello", ["lynn"]), "user-1", "opening");
    expect(again.status).toBe(202);
    const { runId } = await again.json() as { runId: string };
    expect(harness.registry.getRun(runId)?.status).toBe("completed");
    expect(harness.container.countCalls("/internal/run-stream")).toBe(2);
  });

  it("runs a message that is delivered before its run is stored, and ignores one whose run never was", async () => {
    const harness = createCoreHarness();
    let delivered!: Promise<void>;
    harness.beforeEnqueueEnds((message) => {
      delivered = harness.core.executeQueuedRun(message.runId);
      expect(harness.registry.getRun(message.runId)).toBeNull();
      return new Promise((resolve) => setTimeout(resolve, 5));
    });
    expect((await harness.send(runBody("hello"))).status).toBe(202);
    await delivered;
    expect(harness.registry.getRun("run-1")?.status).toBe("completed");
    expect(harness.container.countCalls("/internal/run-stream")).toBe(1);

    await harness.core.executeQueuedRun("run-lost");
    await harness.core.failExhaustedRun("run-lost");
    expect(harness.registry.getRun("run-lost")).toBeNull();
  });

  it("returns the stored run for a repeated request without a second message, and refuses its key for another", async () => {
    const harness = createCoreHarness();
    const queued = baseRun({
      idempotencyKey: "repeated",
      idempotencyFingerprint: JSON.stringify({ input: "hello", gm: true, characters: [], thread: null, nsfwEnabled: false, debug: false, ownModel: false }),
    });
    harness.registry.createQueuedRun(queued, userMessage(queued));
    const replay = await harness.send(runBody("hello"), "user-1", "repeated");
    expect(replay.status).toBe(202);
    await expect(replay.json()).resolves.toMatchObject({ runId: "run-1", status: "queued" });
    const conflict = await harness.send(runBody("different"), "user-1", "repeated");
    expect(conflict.status).toBe(409);
    await expect(conflict.json()).resolves.toMatchObject({ code: "IDEMPOTENCY_KEY_REUSED", runId: "run-1" });
    expect(harness.queued).toEqual([]);
  });

  it.each([
    ["is stopping", () => Response.json({ code: "SHELL_CONTAINER_STOPPING" }, { status: 503 })],
    ["cannot be reached", () => { throw new Error("connection refused"); }],
  ])("accepts a message while the container %s and runs it once when it is delivered again", async (_state, answer) => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const harness = createCoreHarness();
    harness.container.setHandler("/internal/ready", answer);
    expect((await harness.send(runBody("hello"))).status).toBe(202);
    await expect(harness.core.executeQueuedRun("run-1")).rejects.toThrow();
    // The library reports the end of the old container before it starts the next one.
    await harness.core.interruptActiveRuns();
    expect(harness.registry.getRun("run-1")?.status).toBe("queued");
    expect(harness.container.countCalls("/internal/run-stream")).toBe(0);

    harness.container.resetHandler("/internal/ready");
    await harness.core.executeQueuedRun("run-1");
    await harness.core.executeQueuedRun("run-1");
    expect(harness.registry.getRun("run-1")?.status).toBe("completed");
    expect(harness.container.countCalls("/internal/run-stream")).toBe(1);
    expect(harness.registry.getEventsAfter("run-1", 0).filter(({ event }) => event.type === "run.started")).toHaveLength(1);
  });

  it("hands a message back to the queue when the container takes the readiness request but never answers", async () => {
    // AbortSignal.timeout does not follow fake timers.
    const limit = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => AbortSignal.abort(new DOMException("too late", "TimeoutError")));
    const harness = createCoreHarness();
    harness.container.setHandler("/internal/ready", (_input, init) => new Promise((_resolve, reject) => {
      if (init?.signal?.aborted) reject(init.signal.reason);
    }));
    expect((await harness.send(runBody("hello"))).status).toBe(202);
    expect(limit).toHaveBeenCalledExactlyOnceWith(30_000);
    limit.mockRestore();
    await expect(harness.pending[0]).rejects.toThrow("too late");
    expect(harness.registry.getRun("run-1")?.status).toBe("queued");

    harness.container.resetHandler("/internal/ready");
    await harness.core.executeQueuedRun("run-1");
    expect(harness.registry.getRun("run-1")?.status).toBe("completed");
  });

  it.each(["never answers", "stops in the middle of its answer"])("ends the warm-up when the container %s, because the container does not sleep before that", async (state) => {
    // AbortSignal.timeout does not follow fake timers.
    const late = new AbortController();
    const limit = vi.spyOn(AbortSignal, "timeout").mockReturnValue(late.signal);
    const harness = createCoreHarness();
    const asked = Promise.withResolvers<void>();
    let open = true;
    harness.container.setHandler("/internal/ready", (_input, init) => new Promise((resolve, reject) => {
      const end = (fail: (reason: unknown) => void) => init?.signal?.addEventListener("abort", () => {
        open = false;
        fail(init.signal?.reason);
      });
      if (state === "never answers") end(reject);
      else resolve(new Response(new ReadableStream({ start: (body) => end((reason) => body.error(reason)) })));
      asked.resolve();
    }));
    const warmUp = harness.core.fetch(authedGet("/ready"));
    await asked.promise;
    expect(limit).toHaveBeenCalledExactlyOnceWith(30_000);
    limit.mockRestore();
    late.abort(new DOMException("too late", "TimeoutError"));
    const response = await warmUp;
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ code: "SHELL_NOT_READY" });
    expect(open).toBe(false);
  });

  it("reads the answer to a cancellation and to a refused run, because the container does not sleep before that", async () => {
    const harness = createCoreHarness();
    const answers: Response[] = [];
    const answer = (status: number) => () => {
      const response = Response.json({}, { status });
      answers.push(response);
      return response;
    };
    harness.container.openRunStream();
    await harness.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    await vi.waitFor(() => expect(harness.container.countCalls("/internal/run-stream")).toBe(1));
    harness.container.setHandler("/internal/runs/run-1/cancel", answer(202));
    await harness.core.fetch(jsonRequest("/v1/runs/run-1/cancel", {}));
    await harness.drain();

    const errors = captureErrors();
    harness.container.setHandler("/internal/run-stream", answer(503));
    await harness.send(runBody("again"));
    errors();
    expect(harness.registry.getRun("run-2")).toMatchObject({ status: "failed", error: "RUN_EXECUTION_FAILED" });
    expect(answers.map(({ status, bodyUsed }) => [status, bodyUsed])).toEqual([[202, true], [503, true]]);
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

  it("ends the running turn that a restart left behind, even when its message is already acknowledged", async () => {
    const before = createCoreHarness({ maxConcurrency: 1 });
    const stream = before.container.openRunStream();
    await before.core.fetch(jsonRequest("/v1/runs", runBody("hello", ["lynn"])));
    await stream.started;
    await before.core.executeQueuedRun("run-1");
    expect(before.registry.getRun("run-1")?.status).toBe("running");

    const after = createCoreHarness({ maxConcurrency: 1 }, before.registry);
    expect(await (await after.core.fetch(authedGet("/v1/runs/run-1/events"))).text()).toContain("event: run.failed");
    expect(after.registry.getRun("run-1")).toMatchObject({ status: "failed", error: "RUN_INTERRUPTED", engineBearerToken: null });
    expect((await after.send({ ...runBody("again"), thread: { mode: "new" } })).status).toBe(202);
    stream.close();
    await before.drain();
  });

  it("leaves a queued turn to its message after a restart, unless its token has expired", () => {
    const { registry } = createCoreHarness();
    const waiting = baseRun({ engineBearerExpiresAt: Math.floor(Date.now() / 1000) + 600 });
    const expired = baseRun({ runId: "run-2", idempotencyKey: "expired", engineBearerExpiresAt: Math.floor(Date.now() / 1000) - 1 });
    for (const run of [waiting, expired]) registry.createQueuedRun(run, { ...userMessage(run), id: `user:${run.runId}` });
    createCoreHarness({}, registry);
    expect(registry.getRun("run-1")).toMatchObject({ status: "queued", engineBearerToken: "firebase-token" });
    expect(registry.getRun("run-2")).toMatchObject({ status: "failed", error: "RUN_INTERRUPTED" });
    expect(registry.getEventsAfter("run-2", 0).map(({ event }) => event.type)).toEqual(["run.failed"]);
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

  it("rejects inputs above the strict UTF-8 byte cap", async () => {
    const harness = createCoreHarness();
    const response = await harness.core.fetch(jsonRequest("/v1/runs", runBody("界".repeat(11_000))));
    expect(response.status).toBe(413);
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
    await harness.send(runBody("first", ["lynn"]));
    await harness.send(runBody("second", ["lynn"]));

    const latest = await harness.core.fetch(
      authedGet("/v1/messages?threadId=character%3Alynn&limit=2"),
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
      authedGet(`/v1/messages?threadId=character%3Alynn&limit=2&cursor=${latestPage.nextCursor}`),
    );
    await expect(older.json()).resolves.toMatchObject({
      messages: [
        { role: "user", content: "first" },
        { role: "assistant", content: "done" },
      ],
      nextCursor: null,
    });
  });
});
