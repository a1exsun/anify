import type { ThreadEvent } from "@openai/codex-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { authedGet, captureErrors, createCoreHarness, defaultRunEvents, jsonRequest, runBody } from "../helpers/coreHarness.js";

const MESSAGES = [{ role: "system", content: "Rules" }, { role: "user", content: "hello" }];
const TOOLS = [{ type: "function", function: { name: "mcp__anify__save_get" } }];
const CHAT = JSON.stringify({ model: "internal-name", stream: true, messages: MESSAGES, tools: TOOLS });
const REPLY = { text: "Look.", calls: [{ id: "c1", name: "mcp__anify__save_get", arguments: "{}" }], finish: "tool-calls" };

afterEach(() => vi.useRealTimers());

async function running() {
  const harness = createCoreHarness({ assertModelProvider: () => { throw new Error("No gateway."); } });
  const stream = harness.container.openRunStream();
  expect((await harness.core.fetch(jsonRequest("/v1/runs", { ...runBody("hello"), ownModel: true }))).status).toBe(202);
  await stream.started;
  const ask = (chat = CHAT) => harness.core.askPhone("run-1", chat);
  const answer = (callId: string, body: unknown, uid = "user-1") => harness.core.fetch(jsonRequest(`/v1/runs/run-1/model/${callId}`, body, uid));
  const question = (callId: string, uid?: string) => harness.core.fetch(authedGet(`/v1/runs/run-1/model/${callId}`, uid));
  /** A page that follows the run, with everything it has received. */
  const page = async () => {
    const abort = new AbortController();
    const response = await harness.core.fetch(new Request(authedGet("/v1/runs/run-1/events"), { signal: abort.signal }));
    let received = "";
    void response.body!.pipeThrough(new TextDecoderStream()).pipeTo(new WritableStream({ write: (text) => { received += text; } })).catch(() => undefined);
    const asked = async (count = 1) => {
      await vi.waitFor(() => expect(received.match(/event: model\.asked/gu) ?? []).toHaveLength(count));
      return JSON.parse([...received.matchAll(/event: model\.asked\ndata: (.*)/gu)].at(-1)![1]!) as { version: 1; runId: string; callId: string };
    };
    return { asked, received: () => received, leave: () => abort.abort() };
  };
  const finish = async () => {
    for (const event of defaultRunEvents()) stream.emit(event as ThreadEvent);
    stream.close();
    await harness.drain();
  };
  return { ...harness, ask, answer, question, page, finish };
}

describe("a run with the model of the player", () => {
  it("needs no gateway, but cannot be a debug run", async () => {
    const harness = createCoreHarness();
    expect((await harness.core.fetch(jsonRequest("/v1/runs", { ...runBody("hello"), ownModel: true, debug: true }))).status).toBe(400);
  });

  it("asks every page, gives only the messages and tools, and takes the first answer", async () => {
    const { ask, answer, question, page, finish, registry } = await running();
    const first = await page();
    const asked = ask();
    const { callId, ...rest } = await first.asked();
    expect(rest).toEqual({ version: 1, runId: "run-1" });
    // Neither stored nor numbered, so a page that comes back goes on from its last event.
    expect(first.received()).toMatch(/\n\nevent: model\.asked\n/u);
    expect(JSON.stringify(registry.getEventsAfter("run-1", 0))).not.toContain("model.asked");
    expect(await (await page()).asked()).toEqual({ version: 1, runId: "run-1", callId });

    for (let time = 0; time < 2; time += 1) expect(await (await question(callId)).json()).toEqual({ messages: MESSAGES, tools: TOOLS });
    expect((await question(callId, "user-2")).status).toBe(404);
    expect((await answer(callId, REPLY, "user-2")).status).toBe(404);
    expect((await question("other")).status).toBe(409);

    expect((await answer(callId, REPLY)).status).toBe(204);
    expect((await answer(callId, REPLY)).status).toBe(409);
    expect((await question(callId)).status).toBe(409);
    const data = (await asked.text()).split("\n").filter((line) => line.startsWith("data: ")).map((line) => line.slice(6));
    expect(data.pop()).toBe("[DONE]");
    expect(JSON.parse(data[0]!)).toEqual({ choices: [{ finish_reason: "tool_calls", delta: {
      content: "Look.", tool_calls: [{ index: 0, id: "c1", function: { name: "mcp__anify__save_get", arguments: "{}" } }],
    } }] });
    expect(JSON.parse(data[1]!).usage.total_tokens).toBeGreaterThan(50);
    const late = await page();
    await finish();
    expect(late.received()).not.toContain("model.asked");
    expect(registry.getRun("run-1")?.status).toBe("completed");
  });

  it("refuses an answer of any other form and keeps the question open", async () => {
    const { ask, answer, page, finish } = await running();
    const asked = ask(JSON.stringify({ messages: MESSAGES }));
    const { callId } = await (await page()).asked();
    const call = REPLY.calls[0]!;
    for (const body of [
      null, [], "text", {}, { failed: false }, { failed: true, reason: "quota" }, { ...REPLY, model: "x" }, { ...REPLY, text: 1 }, { ...REPLY, finish: "tool_calls" },
      { ...REPLY, finish: "toString" }, { ...REPLY, calls: {} }, { ...REPLY, calls: [null] }, { ...REPLY, calls: [{ ...call, id: "" }] }, { ...REPLY, calls: [{ ...call, name: 1 }] },
      { ...REPLY, calls: [{ ...call, arguments: {} }] }, { ...REPLY, calls: [{ ...call, type: "function" }] },
    ]) expect((await answer(callId, body)).status, JSON.stringify(body)).toBe(400);
    expect((await answer(callId, { ...REPLY, text: "x".repeat(1024 * 1024) })).status).toBe(413);
    expect((await answer(callId, { failed: true })).status).toBe(204);
    expect(await asked.text()).toContain('data: {"error":{"code":"own_model_failed"}}');
    await finish();
  });

  it("fails a run whose question no page has been there to answer for a minute", async () => {
    const { ask, page, drain, registry } = await running();
    const loggedErrors = captureErrors();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    ask();
    await vi.advanceTimersByTimeAsync(59_000);
    const { leave } = await page();
    await vi.advanceTimersByTimeAsync(300_000);
    expect(registry.getRun("run-1")?.status).toBe("running");
    leave();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(registry.getRun("run-1")?.status).toBe("running");
    await vi.advanceTimersByTimeAsync(1_000);
    vi.useRealTimers();
    await drain();
    expect(registry.getRun("run-1")).toMatchObject({ status: "failed", error: "RUN_PHONE_AWAY" });
    expect(JSON.stringify(loggedErrors())).not.toContain("hello");
  });

  it("closes the question with its run, and has none for other runs", async () => {
    const { ask, core, question, page, drain } = await running();
    const asked = ask();
    const { callId } = await (await page()).asked();
    expect((await core.fetch(jsonRequest("/v1/runs/run-1/cancel", {}))).status).toBe(200);
    await drain();
    expect(await asked.text()).not.toContain("data:");
    expect((await question(callId)).status).toBe(409);
    expect(ask().status).toBe(404);
    expect(core.askPhone("unknown", CHAT).status).toBe(404);
  });
});
