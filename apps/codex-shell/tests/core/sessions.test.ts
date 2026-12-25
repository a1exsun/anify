import { describe, expect, it, vi } from "vitest";
import { captureErrors, createCoreHarness, jsonRequest, runBody } from "../helpers/coreHarness.js";
import { baseRun, userMessage } from "../helpers/registry.js";

describe("CodexShellCore stored sessions", () => {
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
});
