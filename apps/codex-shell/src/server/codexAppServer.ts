import { readdirSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import type { CodexOptions, ThreadEvent, ThreadOptions, TurnOptions, Usage } from "@openai/codex-sdk";
import { nativeProgressItem } from "./progressItems.js";

// The binary itself, because its Node launcher passes SIGTERM on and gives its child the default handling back.
const codexRequire = createRequire(createRequire(import.meta.url).resolve("@openai/codex/bin/codex.js"));
const vendor = join(dirname(codexRequire.resolve(`@openai/codex-${process.platform}-${process.arch}/package.json`)), "vendor");
const CODEX_BINARY = join(vendor, readdirSync(vendor)[0]!, "bin", "codex");

type AgentItem = { id: string; type: string; text?: string; phase?: string | null; server?: string; tool?: string; status?: string };
type NativeTurn = { id: string; status: string; error?: { message: string } | null };
type NativeMessage = {
  id?: number | string;
  method?: string;
  result?: { thread?: { id: string }; data?: { skills: NativeSkill[] }[] };
  error?: { message: string };
  params?: {
    threadId?: string;
    turnId?: string;
    item?: AgentItem;
    itemId?: string;
    delta?: string;
    turn?: NativeTurn;
    tokenUsage?: { total: { inputTokens: number; cachedInputTokens: number; outputTokens: number; reasoningOutputTokens: number } };
  };
};

export type CodexThreadPort = {
  runStreamed(input: string, options?: TurnOptions): Promise<{ events: AsyncGenerator<ThreadEvent> }>;
};

export type CodexClientPort = {
  startThread(options?: ThreadOptions): CodexThreadPort;
  resumeThread(id: string, options?: ThreadOptions): CodexThreadPort;
};

type NativeSkill = { name: string; path: string; enabled: boolean };
type CodexSkillInput = Pick<NativeSkill, "name" | "path">;
export type CodexAppServerOptions = Pick<CodexOptions, "env" | "config"> & {
  baseInstructions?: string;
  skillSelectors?: string[];
  skillInputs?: CodexSkillInput[];
  selectedPlugins?: string[];
};

/** @internal Exported for focused skill selection boundary tests. */
export function resolveSkillInputs(selectors: string[], catalog: NativeSkill[], selectedPlugins?: string[]): CodexSkillInput[] {
  return selectors.map((selector) => {
    const matches = catalog.filter((skill) => skill.enabled
      && (skill.name === selector || (!selector.includes(":") && skill.name.endsWith(`:${selector}`)))
      && (!selectedPlugins || selectedPlugins.some((plugin) => skill.name.startsWith(`${plugin}:`))));
    if (matches.length !== 1) throw new Error(`Skill '${selector}' is unavailable or ambiguous in the selected plugins.`);
    const skill = matches[0]!;
    return { name: skill.name, path: skill.path };
  });
}

// Use the installed Codex runtime's native app-server stream. The exec JSONL
// interface used by the TypeScript SDK omits agentMessage deltas.
export class CodexAppServer implements CodexClientPort {
  constructor(private readonly options: CodexAppServerOptions) {}

  startThread(options: ThreadOptions = {}): CodexThreadPort {
    return this.thread(null, options);
  }

  resumeThread(id: string, options: ThreadOptions = {}): CodexThreadPort {
    return this.thread(id, options);
  }

  private thread(id: string | null, options: ThreadOptions): CodexThreadPort {
    return { runStreamed: async (input, turnOptions = {}) => ({
      events: this.run(id, options, input, turnOptions),
    }) };
  }

  private async *run(
    threadId: string | null,
    options: ThreadOptions,
    input: string,
    turnOptions: TurnOptions,
  ): AsyncGenerator<ThreadEvent> {
    const signal = turnOptions.signal;
    const explicitSkills = this.options.skillInputs ? await Promise.all(this.options.skillInputs.map(async skill => ({ ...skill, path: await realpath(skill.path) }))) : undefined;
    signal?.throwIfAborted();
    // Ignores SIGTERM, because a stopping container may signal every process and Codex would drop the turn.
    // Its own process group keeps other signals for the group of the server away.
    const child = spawn("/bin/sh", [
      "-c", 'trap "" TERM; exec "$0" "$@"', CODEX_BINARY, "app-server", "--listen", "stdio://",
    ], { env: this.options.env as NodeJS.ProcessEnv, stdio: ["pipe", "pipe", "pipe"], detached: true });
    const lines = createInterface({ input: child.stdout });
    let stderr = "";
    let processError: Error | null = null;
    const closed = new Promise<string>((resolve) => child.once("close", (code, signal) => resolve(`code ${code}, signal ${signal}`)));
    child.on("error", (error) => { processError = error; lines.close(); });
    child.stderr.on("data", (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-8192); });
    // A write after the end of Codex or after a cancellation fails; the end of its output tells what happened.
    child.stdin.on("error", () => {});
    const send = (message: object) => child.stdin.write(`${JSON.stringify(message)}\n`);
    const startTurn = (skills: CodexSkillInput[]) => send({ id: 2, method: "turn/start", params: {
      threadId,
      input: [
        { type: "text", text: input, text_elements: [] },
        ...skills.map((skill) => ({ type: "skill", ...skill })),
      ],
      effort: options.modelReasoningEffort,
      outputSchema: turnOptions.outputSchema,
    } });
    // Codex then stops the turn and its running commands, which would outlive a kill as they ignore SIGTERM too.
    const abort = () => child.stdin.end();
    const stop = async () => {
      child.stdin.end();
      const kill = setTimeout(() => child.kill("SIGKILL"), 5000);
      const exit = await closed;
      clearTimeout(kill);
      return exit;
    };
    signal?.addEventListener("abort", abort, { once: true });
    const messages = new Map<string, { text: string; visible: boolean }>();
    let usage: Usage = { input_tokens: 0, cached_input_tokens: 0, output_tokens: 0, reasoning_output_tokens: 0 };
    let terminal: NativeTurn | undefined;

    try {
      send({ id: 0, method: "initialize", params: {
        clientInfo: { name: "anify_codex_shell", title: "Anify Codex Shell", version: "0.1.0" },
      } });
      for await (const line of lines) {
        signal?.throwIfAborted();
        const message = JSON.parse(line) as NativeMessage;
        if (message.id !== undefined && message.method) {
          send({ id: message.id, error: { code: -32601, message: "Interactive requests are disabled in Anify Shell." } });
          continue;
        }
        if (message.error) throw new Error(message.error.message);
        if (message.id === 0) {
          send({ method: "initialized", params: {} });
          send({ id: 1, method: threadId ? "thread/resume" : "thread/start", params: {
            ...(threadId ? { threadId } : {}),
            model: options.model,
            cwd: options.workingDirectory,
            baseInstructions: this.options.baseInstructions,
            sandbox: options.sandboxMode,
            approvalPolicy: options.approvalPolicy,
            config: {
              ...this.options.config,
              web_search: options.webSearchMode,
              "sandbox_workspace_write.network_access": options.networkAccessEnabled,
            },
          } });
        } else if (message.id === 1) {
          threadId = message.result?.thread?.id ?? null;
          if (!threadId) throw new Error("Codex app-server did not return a thread id.");
          yield { type: "thread.started", thread_id: threadId };
          if (explicitSkills || this.options.skillSelectors?.length) {
            send({ id: 4, method: "skills/list", params: { ...(options.workingDirectory ? { cwds: [options.workingDirectory] } : {}), forceReload: true } });
          } else {
            startTurn([]);
          }
        } else if (message.id === 4) {
          const catalog = message.result?.data?.flatMap(entry => entry.skills) ?? [];
          startTurn(explicitSkills ? explicitSkills.map(skill => {
            const found = catalog.find(item => item.enabled && item.path === skill.path);
            if (!found) throw new Error(`Published skill was not discovered: ${skill.name}`);
            return { name: found.name, path: found.path };
          }) : resolveSkillInputs(this.options.skillSelectors ?? [], catalog, this.options.selectedPlugins));
        } else if (message.id === 3 && terminal) {
          if (terminal.status === "completed") yield { type: "turn.completed", usage };
          else yield { type: "turn.failed", error: { message: terminal.error?.message ?? `Codex turn ${terminal.status}.` } };
          return;
        }

        const params = message.params;
        if (!params || params.threadId !== threadId) continue;
        if (message.method === "turn/started") yield { type: "turn.started" };
        if ((message.method === "item/started" || message.method === "item/completed") && params.item) {
          const completed = message.method === "item/completed";
          const item = nativeProgressItem(params.item, completed);
          if (item) yield { type: completed ? "item.completed" : "item.started", item };
        }
        if (message.method === "thread/tokenUsage/updated" && params.tokenUsage) {
          const total = params.tokenUsage.total;
          usage = { input_tokens: total.inputTokens, cached_input_tokens: total.cachedInputTokens,
            output_tokens: total.outputTokens, reasoning_output_tokens: total.reasoningOutputTokens };
        }
        if (message.method === "item/started" && params.item?.type === "agentMessage") {
          messages.set(params.item.id, { text: params.item.text ?? "", visible: params.item.phase !== "commentary" });
          if (params.item.phase !== "commentary") {
            yield { type: "item.started", item: { id: params.item.id, type: "agent_message", text: "" } };
          }
        }
        if (message.method === "item/agentMessage/delta" && params.itemId && typeof params.delta === "string") {
          const item = messages.get(params.itemId);
          if (!item) throw new Error("Codex emitted an agent message delta before item/started.");
          item.text += params.delta;
          if (item.visible) yield { type: "item.updated", item: { id: params.itemId, type: "agent_message", text: item.text } };
        }
        if (message.method === "item/completed" && params.item?.type === "agentMessage") {
          const item = params.item;
          yield { type: "item.completed", item: {
            id: item.id, type: "agent_message", text: item.text ?? "",
            ...(item.phase === "commentary" ? { phase: "commentary" } : {}),
          } };
          messages.delete(item.id);
        }
        if (message.method === "turn/completed" && params.turn) {
          terminal = params.turn;
          send({ id: 3, method: "thread/unsubscribe", params: { threadId } });
        }
      }
      signal?.throwIfAborted();
      const exit = await stop();
      throw processError ?? new Error(`Codex app-server exited before turn completion (${exit}). ${stderr}`.trim());
    } finally {
      signal?.removeEventListener("abort", abort);
      await stop();
      lines.close();
    }
  }
}
