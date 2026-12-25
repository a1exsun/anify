import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { tidyRollout } from "../../src/server/tidyRollout.js";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => fs.rm(directory, { recursive: true, force: true })));
});

const line = (type: string, payload: object = {}) => JSON.stringify({ timestamp: "2026-07-10T00:00:00.000Z", type, payload });
const event = (type: string, payload: object = {}) => line("event_msg", { type, ...payload });
const META = line("session_meta", { id: "019d0000-0000-7000-8000-000000000001" });
const compaction = (text: string) => line("compacted", { message: "", window_number: 1, replacement_history: [{ type: "message", text }] });
const turnStart = (name: string) => [
  event("task_started", { turn_id: name }),
  line("turn_context", { turn_id: name, model: "m" }),
  line("response_item", { type: "message", role: "user", text: `${name} asks` }),
  event("user_message", { message: `${name} asks` }),
];
const answer = (name: string) => [
  line("response_item", { type: "function_call_output", output: `${name} result` }),
  line("response_item", { type: "message", role: "assistant", text: `${name} answers` }),
  event("token_count", { info: { total: name } }),
  event("task_complete", { turn_id: name }),
];
const turn = (name: string) => [...turnStart(name), ...answer(name)];

async function tidy(content: string): Promise<string> {
  const directory = await fs.mkdtemp(join(tmpdir(), "anify-tidy-test-"));
  directories.push(directory);
  const path = join(directory, "rollout.jsonl");
  await fs.writeFile(path, content);
  const chunks: Buffer[] = [];
  for await (const chunk of (await tidyRollout(path)).lines()) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}
const file = (...lines: string[]) => lines.map((text) => `${text}\n`).join("");

describe("tidyRollout", () => {
  it("keeps every record of a session that was never compacted, except the repeated tool results", async () => {
    const [first, ...rest] = turn("one");
    expect(await tidy(file(META, first!, event("mcp_tool_call_end", { result: "x".repeat(200_000) }), ...rest, ...turn("two"))))
      .toBe(file(META, ...turn("one"), ...turn("two")));
  });

  it("starts at the last user turn before a compaction between two turns", async () => {
    const tail = [event("task_started", { turn_id: "three" }), compaction("b"), ...turn("three").slice(1), ...turn("four")];
    expect(await tidy(file(META, ...turn("one"), compaction("a"), ...turn("two"), ...tail))).toBe(file(META, ...turn("two"), ...tail));
  });

  it("keeps the beginning of the turn that was compacted while it ran", async () => {
    const compacted = [...turnStart("two"), compaction("b"), line("world_state", { full: true }), ...answer("two")];
    expect(await tidy(file(META, ...turn("one"), ...compacted))).toBe(file(META, ...compacted));
  });

  it("does not count a compaction that was cut off or that Codex could not resume from", async () => {
    const whole = [META, ...turn("one"), ...turn("two")];
    expect(await tidy(file(...whole) + compaction("b").slice(0, -20))).toBe(file(...whole));
    for (const payload of [{ message: "summary" }, { message: "", replacement_history: [] }]) {
      const old = [...whole, line("compacted", payload), ...turn("three")];
      expect(await tidy(file(...old))).toBe(file(...old));
    }
  });

  it("keeps the turn that was interrupted right after its compaction", async () => {
    const interrupted = [...turnStart("two"), compaction("b"), event("turn_aborted", { turn_id: "two" })];
    expect(await tidy(file(META, ...turn("one"), ...interrupted, ...turn("three")))).toBe(file(META, ...interrupted, ...turn("three")));
  });

  it("drops half a last line and completes a last line without its newline", async () => {
    const lines = [META, ...turn("one")];
    expect(await tidy(`${file(...lines)}{"timestamp":"2026-07-10T00:00:00.000Z","type":"respon`)).toBe(file(...lines));
    expect(await tidy(file(...lines).slice(0, -1))).toBe(file(...lines));
  });

  it("keeps unknown and unreadable records in their place, also before the compaction", async () => {
    const unknown = [line("future_record", { a: 1 }), event("future_event"), line("response_item", { type: "future_item" }), "not json", "7"];
    const tail = [...turnStart("two"), compaction("b"), ...unknown, ...answer("two")];
    expect(await tidy(file(META, unknown[0]!, ...turn("one"), ...unknown.slice(1), ...tail))).toBe(file(META, ...unknown, ...tail));
  });

  it("keeps the whole history when turns were rolled back, which may reach behind the compaction", async () => {
    const lines = [META, ...turn("one"), ...turnStart("two"), compaction("b"), ...answer("two"), event("thread_rolled_back", { num_turns: 1 }), ...turn("three")];
    expect(await tidy(file(...lines))).toBe(file(...lines));
  });

  it("splits lines only at newlines and joins characters that two chunks share", async () => {
    const lines = [META, event("agent_message", { message: `\u2028\u2029\r${"界".repeat(100_000)}` }), ...turn("one")];
    expect(await tidy(file(...lines))).toBe(file(...lines));
  });
});
