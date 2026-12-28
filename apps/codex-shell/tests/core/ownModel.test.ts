import type { ThreadEvent } from "@openai/codex-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { authedGet, captureErrors, createCoreHarness, defaultRunEvents, jsonRequest, runBody } from "../helpers/coreHarness.js";

const MESSAGES = [{ role: "system", content: "Rules" }, { role: "user", content: "hello" }];
const TOOLS = [{ type: "function", function: { name: "mcp__anify__save_get" } }];
const CHAT = JSON.stringify({ model: "internal-name", stream: true, messages: MESSAGES, tools: TOOLS });
const REPLY = { text: "Look.", calls: [{ name: "mcp__anify__save_get", arguments: "{}" }], finish: "tool-calls" };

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
      content: "Look.", tool_calls: [{ index: 0, id: `${callId}_0`, function: { name: "mcp__anify__save_get", arguments: "{}" } }],
    } }] });
    // Codex shortens the conversation by this number, so it has to grow with the question.
    expect(JSON.parse(data[1]!).usage.prompt_tokens).toBe(Math.ceil(JSON.stringify({ messages: MESSAGES, tools: TOOLS }).length / 3));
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
      { ...REPLY, finish: "toString" }, { ...REPLY, calls: {} }, { ...REPLY, calls: [null] }, { ...REPLY, calls: [{ ...call, id: "c1" }] }, { ...REPLY, calls: [{ ...call, name: 1 }] },
      { ...REPLY, calls: [{ ...call, arguments: {} }] }, { ...REPLY, calls: Array(33).fill(call) },
    ]) expect((await answer(callId, body)).status, JSON.stringify(body)).toBe(400);
    expect((await answer(callId, { ...REPLY, text: "x".repeat(1024 * 1024) })).status).toBe(413);
    expect((await answer(callId, { failed: true })).status).toBe(204);
    expect(await asked.text()).toContain('data: {"error":{"code":"own_model_failed"}}');
    await finish();
  });

  it("makes valid calls of what a model has written badly, because they stay in the conversation", async () => {
    const { ask, answer, page, finish } = await running();
    const asked = ask();
    const { callId } = await (await page()).asked();
    const bad = [["save get。", "{oops"], ["x".repeat(300), "[1]"], ["", "null"], ["mcp__anify__save_get", '{"a":1}']];
    const calls = [...bad, ...Array(28).fill(bad[3])].map(([name, args]) => ({ name, arguments: args }));
    expect((await answer(callId, { ...REPLY, calls })).status).toBe(204);
    const [line] = (await asked.text()).split("\n").filter((line) => line.startsWith("data: "));
    const written = JSON.parse(line!.slice(6)).choices[0].delta.tool_calls;
    expect(written.slice(0, 4).map((call: any) => [call.function.name, call.function.arguments])).toEqual([
      ["save_get_", "{}"], ["x".repeat(64), "{}"], ["_", "{}"], ["mcp__anify__save_get", '{"a":1}'],
    ]);
    // Short enough and without other characters, as OpenAI and Anthropic demand.
    expect(new Set(written.map(({ id }: any) => id)).size).toBe(32);
    for (const { id } of written) expect(id).toMatch(/^[\w-]{1,40}$/u);
    await finish();
  });

  it("sends signs of life while it waits, and ends a question that a newer one replaces", async () => {
    const { ask, answer, page, finish } = await running();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const first = ask();
    const follower = await page();
    const { callId } = await follower.asked();
    vi.advanceTimersByTime(45_000);
    const second = ask();
    vi.useRealTimers();
    expect(await first.text()).toBe(": waiting\n\n".repeat(4));
    expect((await answer(callId, REPLY)).status).toBe(409);
    expect((await answer((await follower.asked(2)).callId, REPLY)).status).toBe(204);
    expect(await second.text()).toContain("[DONE]");
    await finish();
  });

  it("fails a run whose question a page that is there does not read for a minute", async () => {
    const { ask, page, question, drain, registry } = await running();
    captureErrors();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    ask();
    const status = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); return registry.getRun("run-1")?.status; };
    const first = await page();
    expect(await status(59_000)).toBe("running");
    // It is sent to the next page as well, which gets a minute of its own.
    const second = await page();
    expect(await status(59_000)).toBe("running");
    const { callId } = JSON.parse(/event: model\.asked\ndata: (.*)/u.exec(second.received())![1]!);
    expect((await question(callId)).status).toBe(200);
    expect(await status(200_000)).toBe("running");
    // Whoever has read it is gone, so the page that comes now has to read it again.
    first.leave();
    second.leave();
    expect(await status(100_000)).toBe("running");
    await page();
    expect(await status(59_000)).toBe("running");
    await status(1_000);
    vi.useRealTimers();
    await drain();
    expect(registry.getRun("run-1")).toMatchObject({ status: "failed", error: "RUN_PHONE_AWAY" });
  });

  it("fails a run whose question no page has been there to answer for four minutes", async () => {
    const { ask, page, question, drain, registry } = await running();
    const loggedErrors = captureErrors();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    ask();
    await vi.advanceTimersByTimeAsync(239_000);
    const { leave, received } = await page();
    await vi.advanceTimersByTimeAsync(0);
    await question(JSON.parse(/event: model\.asked\ndata: (.*)/u.exec(received())![1]!).callId);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(registry.getRun("run-1")?.status).toBe("running");
    leave();
    await vi.advanceTimersByTimeAsync(239_000);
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

    const usual = createCoreHarness();
    const stream = usual.container.openRunStream();
    await usual.core.fetch(jsonRequest("/v1/runs", runBody("hello")));
    await stream.started;
    expect(usual.core.askPhone("run-1", CHAT).status).toBe(404);
    await usual.core.interruptActiveRuns();
  });

  it("fails the run and forgets the question when the container stops or the Worker starts again", async () => {
    for (const restart of [false, true]) {
      const { ask, page, core, question, registry, drain } = await running();
      const asked = ask();
      const { callId } = await (await page()).asked();
      if (restart) {
        const after = createCoreHarness({}, registry);
        expect((await after.core.fetch(authedGet(`/v1/runs/run-1/model/${callId}`))).status).toBe(409);
      } else {
        await core.interruptActiveRuns();
        await drain();
        expect(await asked.text()).not.toContain("data:");
        expect((await question(callId)).status).toBe(409);
      }
      expect(registry.getRun("run-1")).toMatchObject({ status: "failed", error: "RUN_INTERRUPTED" });
    }
  });

  it("gives a run ten minutes, and the usual one its configured time", async () => {
    for (const ownModel of [true, false]) {
      const harness = createCoreHarness();
      await harness.send({ ...runBody("hello"), ownModel });
      expect(harness.container.runPayloads()).toMatchObject([{ runTimeoutMs: ownModel ? 600_000 : 270_000 }]);
    }
  });
});
