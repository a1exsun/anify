import { afterEach, expect, it, vi } from "vitest";
import { CodexShell } from "../../src/index.js";

afterEach(() => { vi.restoreAllMocks(); });

it("answers the published prompts and personas through the binding and sends every other request to Engine", async () => {
  const upstream = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("engine"));
  const binding = { fetch: vi.fn(async () => new Response(null, { status: 304 })) };
  const egress = (request: Request) => CodexShell.outboundByHost!["engine.example"]!(
    request, { ENGINE_PROMPTS: binding } as never, { containerId: "c", className: "CodexShell" } as never);

  const prompts = new Request("https://engine.example/api/v1/prompts/latest", { headers: { "if-none-match": '"1-a"' } });
  expect((await egress(prompts)).status).toBe(304);
  expect(binding.fetch).toHaveBeenCalledExactlyOnceWith(prompts);
  const persona = new Request("https://engine.example/api/v1/personas/lynn");
  expect((await egress(persona)).status).toBe(304);
  expect(binding.fetch).toHaveBeenLastCalledWith(persona);
  expect(upstream).not.toHaveBeenCalled();

  const tool = new Request("https://engine.example/mcp", { method: "POST", body: "{}" });
  expect(await (await egress(tool)).text()).toBe("engine");
  expect(upstream).toHaveBeenCalledExactlyOnceWith(tool);
  expect(binding.fetch).toHaveBeenCalledTimes(2);
});
