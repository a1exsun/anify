import { afterEach, expect, it, vi } from "vitest";
import { asPrivate, startOwnModel } from "../../src/server/ownModel.js";

const network = globalThis.fetch;
afterEach(() => vi.unstubAllGlobals());

it("asks the host of the page and leaves out private text of earlier turns, also when Codex has cut a mark off", async () => {
  const asked: { url: string; messages: { content: string }[] }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push({ url, ...JSON.parse(String(init.body)) });
    return new Response('data: {"choices":[{"delta":{"content":"Hi"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n', { headers: { "content-type": "text/event-stream" } });
  });
  const { provider, close } = await startOwnModel({ runId: "run-1", runTimeoutMs: 5_000 });
  const message = (text: string) => ({ type: "message", role: "user", content: text });
  const whole = `Turn ${asPrivate("secret one")} hello ${asPrivate("secret two")} there`;
  const response = await network(`${provider.modelProviderBaseUrl}/responses`, {
    method: "POST", headers: { authorization: `Bearer ${provider.modelProviderApiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ input: [whole, whole.slice(0, 25), whole.slice(20, 53), "plain"].map(message) }),
  });
  expect(await response.text()).toContain("response.completed");
  await close();
  expect(asked[0]!.url).toBe("http://phone.model/run-1");
  expect(asked[0]!.messages.map(({ content }) => content)).toEqual(["Turn  hello  there", "Turn ", " hello ", "plain"]);
});

it("waits for an answer as long as the run may take, not only the usual two minutes", async () => {
  let answer!: (response: Response) => void;
  const asked = vi.fn(() => new Promise<Response>((resolve) => { answer = resolve; }));
  vi.stubGlobal("fetch", asked);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const { provider, close } = await startOwnModel({ runId: "run-1", runTimeoutMs: 600_000 });
  try {
    const response = network(`${provider.modelProviderBaseUrl}/responses`, {
      method: "POST", headers: { authorization: `Bearer ${provider.modelProviderApiKey}`, "content-type": "application/json" }, body: JSON.stringify({ input: [] }),
    });
    while (!asked.mock.calls.length) await new Promise(setImmediate);
    vi.advanceTimersByTime(590_000);
    answer(new Response('data: {"choices":[{"delta":{"content":"Hi"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n', { headers: { "content-type": "text/event-stream" } }));
    expect(await (await response).text()).toContain("response.completed");
  } finally {
    vi.useRealTimers();
    await close();
  }
});
