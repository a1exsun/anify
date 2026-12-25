import { createServer } from "node:http";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { CodexAppServer, resolveSkillInputs, type CodexAppServerOptions } from "../../src/server/codexAppServer.js";
import type { ThreadEvent, ThreadOptions } from "@openai/codex-sdk";

it("streams native Codex text before completion, resumes the thread, and cancels active generation", async () => {
  const home = await mkdtemp(join(tmpdir(), "anify-native-stream-"));
  const skillPath = join(home, "skills", "native-workflow", "SKILL.md");
  await mkdir(join(home, "skills", "native-workflow"), { recursive: true });
  await writeFile(skillPath, "---\nname: native-workflow\ndescription: Test native skill attachment.\n---\nNATIVE_SKILL_BODY_PROOF: Follow the complete packaged workflow.\n");
  let release: (() => void) | undefined;
  let requests = 0;
  const requestBodies: string[] = [];
  const server = createServer(async (request, response) => {
    if (request.url !== "/responses") { response.writeHead(404).end(); return; }
    let body = "";
    for await (const chunk of request) body += chunk.toString();
    requestBodies.push(body);
    requests += 1;
    response.writeHead(200, { "content-type": "text/event-stream" });
    const send = (type: string, fields: object) => response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...fields })}\n\n`);
    const item = { type: "message", role: "assistant", id: `msg_${requests}`, phase: "final_answer", content: [] };
    send("response.created", { response: { id: `resp_${requests}` } });
    const reasoning = { type: "reasoning", id: `reasoning_${requests}`, summary: [] };
    send("response.output_item.added", { output_index: 0, item: reasoning });
    send("response.output_item.done", { output_index: 0, item: { ...reasoning, summary: [{ type: "summary_text", text: "Private reasoning summary" }] } });
    const commentary = { ...item, id: "commentary", phase: "commentary" };
    send("response.output_item.added", { output_index: 0, item: commentary });
    send("response.output_text.delta", { item_id: commentary.id, output_index: 0, content_index: 0, delta: "Internal progress" });
    send("response.output_item.done", { output_index: 0, item: { ...commentary, content: [{ type: "output_text", text: "Internal progress" }] } });
    send("response.output_item.added", { output_index: 0, item });
    send("response.output_text.delta", { item_id: item.id, output_index: 0, content_index: 0, delta: "首" });
    await new Promise<void>((resolve) => { release = resolve; });
    send("response.output_text.delta", { item_id: item.id, output_index: 0, content_index: 0, delta: "字" });
    send("response.output_item.done", { output_index: 0, item: { ...item, content: [{ type: "output_text", text: "首字" }] } });
    send("response.completed", { response: { id: `resp_${requests}`, usage: {
      input_tokens: 42, input_tokens_details: { cached_tokens: 12 }, output_tokens: 2,
      output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 44,
    } } });
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test server port.");
  const clientOptions: CodexAppServerOptions = {
    env: { PATH: process.env.PATH ?? "", HOME: home, CODEX_HOME: home },
    baseInstructions: "Anify native game system instruction test.",
    skillSelectors: ["native-workflow"],
    config: { model_supports_reasoning_summaries: true, developer_instructions: "Anify native developer instruction test: emit only player-visible text.", model_provider: "test", model_providers: { test: {
      name: "test", base_url: `http://127.0.0.1:${address.port}`, wire_api: "responses", requires_openai_auth: false,
    } }, features: { shell_tool: false, unified_exec: false }, web_search: "disabled" },
  };
  const client = new CodexAppServer(clientOptions);
  const options: ThreadOptions = { model: "deepseek-ai/DeepSeek-V4-Flash", modelReasoningEffort: "high" as const, approvalPolicy: "never" as const, sandboxMode: "read-only" as const };
  let threadId = "";
  try {
    for (let turn = 0; turn < 2; turn += 1) {
      if (turn === 1) {
        clientOptions.baseInstructions = "Updated Anify native game system instructions on resume.";
        const publishedRoot = join(home, 'published');
        const publishedPath = join(publishedRoot, '.agents', 'skills', 'native-workflow', 'SKILL.md');
        await mkdir(join(publishedRoot, '.agents', 'skills', 'native-workflow'), { recursive: true });
        options.workingDirectory = publishedRoot;
        await writeFile(publishedPath, "---\nname: native-workflow\ndescription: Published workflow.\n---\nLATEST_PUBLISHED_SKILL_PROOF\n");
        clientOptions.skillInputs = [{ name: "native-workflow", path: publishedPath }];
      }
      const thread = turn === 0 ? client.startThread(options) : client.resumeThread(threadId, options);
      const events: ThreadEvent[] = [];
      const stream = await thread.runStreamed("Use $fixture:native-workflow. Reply with two characters.", { signal: AbortSignal.timeout(20_000) });
      for await (const event of stream.events) {
        events.push(event);
        if (event.type === "thread.started") {
          if (threadId) expect(event.thread_id).toBe(threadId);
          threadId = event.thread_id;
        }
        if (event.type === "item.updated" && event.item.type === "agent_message" && event.item.text === "首") {
          expect(events.some((candidate) => candidate.type === "turn.completed")).toBe(false);
          expect(release).toBeTypeOf("function");
          release?.();
        }
      }
      expect(events.filter((event) => event.type === "item.updated").map((event) => event.item)).toEqual([
        { id: `msg_${turn + 1}`, type: "agent_message", text: "首" },
        { id: `msg_${turn + 1}`, type: "agent_message", text: "首字" },
      ]);
      expect(events).toContainEqual({ type: "item.completed", item: { id: "commentary", type: "agent_message", phase: "commentary", text: "Internal progress" } });
      expect(events.at(-1)?.type).toBe("turn.completed");
      expect(events).toContainEqual({ type: "item.started", item: { id: `reasoning_${turn + 1}`, type: "reasoning", text: "" } });
      expect(events).toContainEqual({ type: "item.started", item: { id: `msg_${turn + 1}`, type: "agent_message", text: "" } });
      expect(JSON.stringify(events)).not.toContain("Private reasoning summary");
      expect(JSON.parse(requestBodies[turn]).reasoning.effort).toBe("high");
      expect(JSON.parse(requestBodies[turn]).instructions).toBe(clientOptions.baseInstructions);
      expect(requestBodies[turn]).toContain("Anify native developer instruction test");
      expect(requestBodies[turn]).toContain(turn === 0 ? "NATIVE_SKILL_BODY_PROOF" : "LATEST_PUBLISHED_SKILL_PROOF");
    }
    const controller = new AbortController();
    const interrupted = await client.resumeThread(threadId, options).runStreamed("Cancel this response.", { signal: controller.signal });
    await expect((async () => {
      for await (const event of interrupted.events) {
        if (event.type === "item.updated") controller.abort();
      }
    })()).rejects.toMatchObject({ name: "AbortError" });
    expect(requests).toBe(3);
  } finally {
    release?.();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}, 50_000);


it("resolves skill aliases only inside selected enabled plugins and rejects ambiguity", () => {
  const image = { name: "anify-gm:anify-adventure-image", path: "/installed/gm/image/SKILL.md", enabled: true };
  const other = { name: "anify-other:anify-adventure-image", path: "/installed/other/image/SKILL.md", enabled: true };
  expect(resolveSkillInputs(["anify-adventure-image"], [image, other], ["anify-gm"])).toEqual([{ name: image.name, path: image.path }]);
  expect(resolveSkillInputs([image.name], [image], ["anify-gm"])).toEqual([{ name: image.name, path: image.path }]);
  expect(() => resolveSkillInputs([other.name], [other], ["anify-gm"])).toThrow("unavailable");
  expect(() => resolveSkillInputs(["anify-adventure-image"], [image, other], ["anify-gm", "anify-other"])).toThrow("ambiguous");
  expect(() => resolveSkillInputs([image.name], [{ ...image, enabled: false }], ["anify-gm"])).toThrow("unavailable");
});
