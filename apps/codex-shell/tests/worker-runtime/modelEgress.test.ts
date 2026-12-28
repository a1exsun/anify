import { afterEach, expect, it, vi } from "vitest";
import { CodexShell } from "../../src/index.js";
import type { WorkerEnv } from "../../src/worker/env.js";

const URL = "https://gateway.example/api/v1/chat/completions";
const env = {
  ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: "https://gateway.example",
  ANIFY_CODEX_SHELL_MODEL: "gateway-model",
  OIY_PREVIEW_API_KEY: "gateway-key",
} as unknown as WorkerEnv;
const egress = (request: Request, workerEnv = env) =>
  CodexShell.outboundByHost!["gateway.example"]!(request, workerEnv as never, { containerId: "c", className: "CodexShell" } as never);
const chat = (url = URL, model = "gateway-model") => new Request(url, {
  method: "POST", headers: { authorization: "Bearer container-supplied", "x-extra": "dropped" }, body: JSON.stringify({ model, stream: true }),
});

afterEach(() => vi.unstubAllGlobals());

it("adds only the gateway key to the fixed request and streams the reply", async () => {
  const upstream = vi.fn(async (_url: string, _init: RequestInit) => new Response("data: [DONE]\n\n", {
    headers: { "content-type": "text/event-stream", "set-cookie": "session=1" },
  }));
  vi.stubGlobal("fetch", upstream);
  const response = await egress(chat());
  expect(await response.text()).toBe("data: [DONE]\n\n");
  expect([...response.headers.keys()]).toEqual(["content-type"]);
  expect(upstream).toHaveBeenCalledExactlyOnceWith(URL, {
    method: "POST", redirect: "manual", body: JSON.stringify({ model: "gateway-model", stream: true }),
    headers: { authorization: "Bearer gateway-key", "content-type": "application/json", accept: "text/event-stream" },
  });
});

it("registers only Engine and the gateway and never forwards other hosts, paths, methods or models", async () => {
  expect(Object.keys(CodexShell.outboundByHost!)).toEqual(["engine.example", "gateway.example", "phone.model"]);
  const upstream = vi.fn();
  vi.stubGlobal("fetch", upstream);
  for (const request of [
    new Request(URL),
    ...["https://gateway.example/api/v1/models", `${URL}?debug=1`, URL.replace("https", "http"), URL.replace("gateway", "other")].map((url) => chat(url)),
    chat(URL, "other-model"),
  ]) expect((await egress(request)).status).toBe(403);
  expect(upstream).not.toHaveBeenCalled();
});

it("rejects upstream redirects so the key cannot leave the fixed host", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 307, headers: { location: "https://elsewhere.example" } })));
  const response = await egress(chat());
  expect(response.status).toBe(502);
  expect(response.headers.get("location")).toBeNull();
});

it("hands a question for the page of the player to the Durable Object of the asking container only", async () => {
  const askPhone = vi.fn(async (_runId: string, _chat: string) => new Response("data: [DONE]\n\n"));
  const get = vi.fn((_id: string) => ({ askPhone }));
  const phone = (request: Request) => CodexShell.outboundByHost!["phone.model"]!(
    request, { CODEX_SHELL: { idFromString: (id: string) => id, get } } as never, { containerId: "c", className: "CodexShell" } as never);
  expect(await (await phone(new Request("http://phone.model/run-1", { method: "POST", body: "{}" }))).text()).toBe("data: [DONE]\n\n");
  expect(get).toHaveBeenCalledExactlyOnceWith("c");
  expect(askPhone).toHaveBeenCalledExactlyOnceWith("run-1", "{}");
  for (const request of [new Request("http://phone.model/run-1"), new Request("http://phone.model/", { method: "POST" })]) {
    expect((await phone(request)).status).toBe(403);
  }
});
