import assert from "node:assert/strict";
import test from "node:test";

import {
  adventureAwaitsGmRun,
  adventureRunRequiresExplicitRetry,
  clearAdventureOpeningFailure,
  clearAdventureRunIdempotencyKey,
  getAdventureOpeningFailure,
  getAdventureRunIdempotencyKey,
  reconcileAdventureOpeningFailureScope,
  setAdventureOpeningFailure,
} from "../src/lib/adventure-run-guard.ts";
import { buildBattleDisplayAllies } from "../src/lib/battle-display-allies.ts";
import { parseChatContent } from "../src/lib/parseChatSegments.ts";
import { publicCodexRunFailureMessage, formatCodexRunFailure } from "../src/lib/codex-shell/errors.ts";
import {
  itemMetadataById,
  parseCodexOutput,
  resolveItemGiveMarker,
  splitCharacterReplyBlocksBySpeaker,
} from "../src/lib/codex-shell/output.ts";
import { hideRetriedRuns } from "../src/lib/codex-shell/retried.ts";
import { decodeSseStream, parseSseFrame } from "../src/lib/codex-shell/sse.ts";
import {
  isCodexActiveRunConflict,
  isRetryableCodexShellStatus,
} from "../src/lib/codex-shell/types.ts";

function createMemoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(key, value); },
  };
}

test("SSE parser preserves ids, named events, and multiline data", () => {
  assert.deepEqual(
    parseSseFrame("id: 7\nevent: message.completed\ndata: {\"text\":\"one\"}\ndata: tail"),
    {
      id: "7",
      event: "message.completed",
      data: "{\"text\":\"one\"}\ntail",
      retry: undefined,
    },
  );
});

test("SSE decoder handles CRLF frames split across byte chunks", async () => {
  const encoder = new TextEncoder();
  const chunks = [
    "id: 1\r\nevent: run.started\r\nda",
    "ta: {\"version\":1}\r\n\r\nid: 2\nevent: run.completed\ndata: {}\n\n",
  ];
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
      controller.close();
    },
  });

  const frames = [];
  for await (const frame of decodeSseStream(stream)) frames.push(frame);
  assert.deepEqual(frames.map((frame) => [frame.id, frame.event]), [
    ["1", "run.started"],
    ["2", "run.completed"],
  ]);
});

test("GM output parser removes valid line markers and leaves malformed lines visible", () => {
  const parsed = parseCodexOutput([
    "Moonlight crosses the gate.",
    "[SYSTEM_MESSAGE: {\"tier\":\"success_with_cost\",\"title\":\"Listen\",\"description\":\"A branch snaps.\"}]",
    "[CHOICES: [\"Enter\",\"Wait\",\"Return\"]]",
    "[BROKEN: nope]",
  ].join("\n"));

  assert.equal(parsed.text, "Moonlight crosses the gate.\n[BROKEN: nope]");
  assert.deepEqual(parsed.markers.map((marker) => marker.type), ["SYSTEM_MESSAGE", "CHOICES"]);
});

test("streaming prose is visible while an unfinished marker remains hidden", () => {
  expectStreaming("首", "首");
  expectStreaming('首字\n[CHOICES: ["前进",', "首字");
  assert.equal(parseCodexOutput('首字\n[CHOICES: ["前进",').text, '首字\n[CHOICES: ["前进",');
  function expectStreaming(input: string, text: string) {
    assert.equal(parseCodexOutput(input, { streaming: true }).text, text);
  }
});

test("a streamed check card becomes available as soon as its marker is complete", () => {
  const payload = { tier: "success_with_cost", title: "Perception", description: "15 vs DC 12 — success." };
  const marker = `[SYSTEM_MESSAGE: ${JSON.stringify(payload)}]`;
  for (let length = 1; length < marker.length; length++) {
    assert.deepEqual(parseCodexOutput(marker.slice(0, length), { streaming: true }), { text: "", markers: [] });
  }
  const markers = [{ type: "SYSTEM_MESSAGE", payload }];
  assert.deepEqual(parseCodexOutput(marker, { streaming: true }), { text: "", markers });
  assert.deepEqual(parseCodexOutput(`${marker}\nYou spot tracks.\n[CHOICES: [`, { streaming: true }), {
    text: "You spot tracks.", markers,
  });
});

test("GM output parser accepts only the five exact Web marker payloads", () => {
  const valid = [
    '[CHOICES: ["Enter","Wait","Return"]]',
    '[BATTLE: {"enemyId":"corrupted-forest-wolf"}]',
    '[ADVENTURE_END: {"outcome":"success","flagsSet":["forest-cleared"]}]',
    '[ITEM_GIVE: {"itemId":"common-longsword","quantity":1}]',
    '[SYSTEM_MESSAGE: {"tier":"failure","title":"Wisdom (Perception)","description":"8 vs DC 14 — failure."}]',
  ];
  const invalid = [
    '[QUEST_OFFER: {"id":"quest-id"}]',
    '[CHOICES: ["Enter","Wait"]]',
    '[BATTLE: {"enemyId":"corrupted-forest-wolf","name":"Wolf"}]',
    '[ADVENTURE_END: {"outcome":"unknown","flagsSet":[]}]',
    '[ITEM_GIVE: {"itemId":"common-longsword","quantity":1,"name":"Sword"}]',
    '[SYSTEM_MESSAGE: {"tier":"damage","title":"Hit","description":"-5 HP"}]',
  ];

  const parsed = parseCodexOutput([...valid, ...invalid].join("\n"));
  assert.deepEqual(parsed.markers.map((marker) => marker.type), [
    "CHOICES",
    "BATTLE",
    "ADVENTURE_END",
    "ITEM_GIVE",
    "SYSTEM_MESSAGE",
  ]);
  assert.equal(parsed.text, invalid.join("\n"));
});

test("ITEM_GIVE projection accepts only exact Engine catalog identifiers and quantities", () => {
  const catalog = new Map([
    ["common-longsword", {
      name: "Common Longsword",
      description: "A dependable steel blade.",
      icon: "/items/common-longsword.png",
    }],
  ]);

  assert.deepEqual(
    resolveItemGiveMarker({ itemId: "common-longsword", quantity: 2 }, catalog),
    {
      itemId: "common-longsword",
      quantity: 2,
      name: "Common Longsword",
      description: "A dependable steel blade.",
      icon: "/items/common-longsword.png",
    },
  );
  assert.equal(
    resolveItemGiveMarker({
      itemId: "common-longsword",
      quantity: 2,
      name: "Plugin-authored override",
    }, catalog),
    null,
  );
  assert.equal(resolveItemGiveMarker({ itemId: "unknown-item", quantity: 1 }, catalog), null);
  assert.equal(resolveItemGiveMarker({ itemId: "common-longsword", quantity: 1.5 }, catalog), null);
  assert.equal(resolveItemGiveMarker({ itemId: "common-longsword" }, catalog), null);
});

test("ITEM_GIVE projection resolves GM-created items from the committed save", () => {
  const items = itemMetadataById(
    [{ id: "common-longsword", name: "Common Longsword", description: "A dependable steel blade." }],
    [{ itemId: "original-oracle-decree-copy", name: "Original Oracle Decree Copy", description: "A transcript.", icon: "📜" }],
  );

  assert.deepEqual(resolveItemGiveMarker({ itemId: "original-oracle-decree-copy", quantity: 1 }, items), {
    itemId: "original-oracle-decree-copy",
    quantity: 1,
    name: "Original Oracle Decree Copy",
    description: "A transcript.",
    icon: "📜",
  });
  assert.equal(resolveItemGiveMarker({ itemId: "common-longsword", quantity: 1 }, items)?.name, "Common Longsword");
});

test("an action that is still open stays hidden while the reply streams, and shows as it is after the end", () => {
  const says = (text: string) => ({ type: "dialogue", text });
  const does = (text: string) => ({ type: "narrative", text });
  for (const [content, streamed, ended] of [
    ["[点头", [], [says("[点头")]],
    ["[点头] 走吧。", [does("点头"), says("走吧。")], [does("点头"), says("走吧。")]],
    ["走吧。[举起提灯", [says("走吧。")], [says("走吧。[举起提灯")]],
    ["[nods] Come on. [lifts the", [does("nods"), says("Come on.")], [does("nods"), says("Come on. [lifts the")]],
    ["Come on. [lifts [the", [says("Come on.")], [says("Come on. [lifts [the")]],
  ] as const) {
    assert.deepEqual(parseChatContent(content, true), streamed, `${content} while it streams`);
    assert.deepEqual(parseChatContent(content, false), ended, `${content} after the end`);
  }
});

test("group character parser assigns each named block to its speaker", () => {
  assert.deepEqual(
    splitCharacterReplyBlocksBySpeaker(
      "Lynn:\n[smiles]\nLead on.\nLyra: [nods]\nI'm ready.",
      [{ id: "lynn", aliases: ["Lynn"] }, { id: "lyra", aliases: ["Lyra"] }],
    ),
    [
      { speakerId: "lynn", text: "[smiles]\nLead on." },
      { speakerId: "lyra", text: "[nods]\nI'm ready." },
    ],
  );
});

test("group character parser maps English plugin prefixes to localized party members", () => {
  assert.deepEqual(
    splitCharacterReplyBlocksBySpeaker(
      "Lynn Tale: 我来带路。\nLyra Oravia: 保持警惕。",
      [
        { id: "lynn", aliases: ["琳恩", "Lynn", "Lynn Tale", "Anify-Lynn"] },
        { id: "lyra", aliases: ["莱拉", "Lyra", "Lyra Oravia", "Anify-Lyra"] },
      ],
    ),
    [
      { speakerId: "lynn", text: "我来带路。" },
      { speakerId: "lyra", text: "保持警惕。" },
    ],
  );
});

test("single-member group parser also removes the canonical plugin prefix", () => {
  assert.deepEqual(
    splitCharacterReplyBlocksBySpeaker(
      "Lynn Tale: 我来带路。",
      [{ id: "lynn", aliases: ["琳恩", "Lynn Tale", "Anify-Lynn"] }],
    ),
    [{ speakerId: "lynn", text: "我来带路。" }],
  );
});

test("only an active-thread conflict attaches to an existing Codex run", () => {
  assert.equal(isCodexActiveRunConflict(409, {
    code: "THREAD_RUN_ACTIVE",
    runId: "run-active",
  }), true);
  assert.equal(isCodexActiveRunConflict(409, {
    code: "IDEMPOTENCY_KEY_REUSED",
    runId: "run-unrelated",
  }), false);
  assert.equal(isCodexActiveRunConflict(409, {
    code: "THREAD_RUN_ACTIVE",
  }), false);
  assert.equal(isCodexActiveRunConflict(400, {
    code: "THREAD_RUN_ACTIVE",
    runId: "run-active",
  }), false);
});

test("SSE reconnects only retry transient Shell HTTP statuses", () => {
  assert.equal(isRetryableCodexShellStatus(408), true);
  assert.equal(isRetryableCodexShellStatus(429), true);
  assert.equal(isRetryableCodexShellStatus(503), true);
  assert.equal(isRetryableCodexShellStatus(401), false);
  assert.equal(isRetryableCodexShellStatus(403), false);
  assert.equal(isRetryableCodexShellStatus(404), false);
});

test("stable Shell failures render concise retry guidance instead of internal codes", () => {
  assert.equal(
    publicCodexRunFailureMessage("RUN_PROVIDER_UNAVAILABLE", "en"),
    "AI service is temporarily unavailable. Please retry.",
  );
  assert.equal(
    publicCodexRunFailureMessage("RUN_TIMEOUT", "en"),
    "AI response timed out. Please retry.",
  );
  assert.equal(publicCodexRunFailureMessage("custom failure", "en"), "custom failure");
  assert.equal(publicCodexRunFailureMessage("RUN_QUEUE_EXHAUSTED", "zh"), "AI 响应失败，请重试。");
  assert.equal(publicCodexRunFailureMessage("RUN_TIMEOUT", "zh"), "AI 响应超时，请重试。");
  assert.equal(publicCodexRunFailureMessage("RUN_INTERRUPTED", "zh"), "AI 响应已中断，请重试以恢复会话。");
});

test("partial streamed content never hides the terminal failure notice", () => {
  assert.equal(
    formatCodexRunFailure("尚未完成的回复", "RUN_INTERRUPTED", "zh"),
    "尚未完成的回复\n\nAI 响应已中断，请重试以恢复会话。",
  );
  assert.equal(formatCodexRunFailure("", "RUN_TIMEOUT", "en"), "AI response timed out. Please retry.");
});

test("failed adventure starts block automatic replay until explicit retry rotates the idempotency key", () => {
  assert.equal(adventureRunRequiresExplicitRetry("failed"), true);
  assert.equal(adventureRunRequiresExplicitRetry("cancelled"), true);
  assert.equal(adventureRunRequiresExplicitRetry("completed"), false);
  const storage = createMemoryStorage();
  const attempt = { kind: "start", scope: "start:anthromyth:forest:lynn+lyra" } as const;
  const ids = ["first", "retry"];
  const createId = () => ids.shift() ?? "unexpected";

  const firstKey = getAdventureRunIdempotencyKey(storage, attempt, createId);
  assert.equal(getAdventureRunIdempotencyKey(storage, attempt, createId), firstKey);

  clearAdventureRunIdempotencyKey(storage, attempt);
  setAdventureOpeningFailure(storage, { scope: attempt.scope, message: "Codex run failed." });
  assert.deepEqual(getAdventureOpeningFailure(storage, attempt.scope), {
    scope: attempt.scope,
    message: "Codex run failed.",
  });

  clearAdventureOpeningFailure(storage, attempt.scope);
  const retryKey = getAdventureRunIdempotencyKey(storage, attempt, createId);
  assert.notEqual(retryKey, firstKey);
  assert.equal(getAdventureOpeningFailure(storage, attempt.scope), null);
});

test("a failed start follows the canonical session scope and blocks automatic opening replay", () => {
  const storage = createMemoryStorage();
  const startScope = "start:anthromyth:forest:lynn_tale+lyra_oravia";
  const openingScope = "opening:session-1";
  setAdventureOpeningFailure(storage, { scope: startScope, message: "Shell interrupted." });

  assert.deepEqual(
    reconcileAdventureOpeningFailureScope(storage, openingScope, [startScope]),
    { scope: openingScope, message: "Shell interrupted." },
  );
  assert.equal(getAdventureOpeningFailure(storage, startScope), null);
  assert.deepEqual(getAdventureOpeningFailure(storage, openingScope), {
    scope: openingScope,
    message: "Shell interrupted.",
  });
});

test("Battle projects canonical Lynn and Lyra party members as display-only plugin allies", () => {
  const allies = buildBattleDisplayAllies(
    ["lynn", "lyra"],
    [
      {
        id: "lynn",
        codexPluginId: "anify-lynn",
        name: "琳恩",
        description: "",
        role: "companion",
        baseFavorability: 0,
        attributes: { perception: 1, agility: 1, strength: 1, intelligence: 1, charisma: 1 },
      },
      {
        id: "lyra",
        codexPluginId: "anify-lyra",
        name: "莱拉",
        description: "",
        role: "companion",
        baseFavorability: 0,
        attributes: { perception: 1, agility: 1, strength: 1, intelligence: 1, charisma: 1 },
      },
    ],
  );
  assert.deepEqual(allies.map(({ id, pluginId }) => ({ id, pluginId })), [
    { id: "lynn", pluginId: "anify-lynn" },
    { id: "lyra", pluginId: "anify-lyra" },
  ]);
});

test("an unbound Campaign 0 awaits its GM run while other active adventures wait for the player", () => {
  assert.equal(adventureAwaitsGmRun(null), true);
  assert.equal(adventureAwaitsGmRun({ phase: "opening", campaignZero: false, gmThreadId: "gm:new" }), true);
  assert.equal(adventureAwaitsGmRun({ phase: "active", campaignZero: true, gmThreadId: null }), true, "Engine-started Campaign 0 still needs its Web thread");
  assert.equal(adventureAwaitsGmRun({ phase: "active", campaignZero: true, gmThreadId: "gm:bound" }), false);
  assert.equal(adventureAwaitsGmRun({ phase: "active", campaignZero: false, gmThreadId: null }), false, "the first player action binds other unbound adventures");
});

test("a failed run is hidden only once the same text was sent again without an answer in between", () => {
  const message = (runId: string, role: "user" | "assistant", content: string, status: "final" | "error" = "final") =>
    ({ id: `${role}:${runId}`, runId, role, content, status, timestamp: 0 });
  const shown = (messages: ReturnType<typeof message>[]) => hideRetriedRuns(messages).map(({ id }) => id);

  // Live, and from the history, which has no reply for a failed run.
  assert.deepEqual(shown([message("1", "user", "Look"), message("1", "assistant", "Failed", "error"), message("2", "user", "Look")]), ["user:2"]);
  assert.deepEqual(shown([message("1", "user", "Look"), message("2", "user", "Look"), message("3", "user", "Look")]), ["user:3"]);
  assert.deepEqual(shown([message("1", "user", '[ANIFY_IMMERSIVE_TURN: {"action":"Look"}]'), message("2", "user", "Look")]), ["user:2"]);
  assert.deepEqual(shown([message("1", "user", "Look"), message("2", "user", "Wait")]), ["user:1", "user:2"]);
  assert.deepEqual(shown([message("1", "user", "Look"), message("1", "assistant", "A door."), message("2", "user", "Look")]),
    ["user:1", "assistant:1", "user:2"]);
});
