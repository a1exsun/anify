#!/usr/bin/env node
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { assertWebAdventureEndOutput, assertWebAdventureOutput } from "./e2e-output-contract.ts";
import { previewPlayerSaveUrl, resolvePreviewCodexGateway } from "./e2e-preview-target.ts";

type JsonObject = { [key: string]: JsonValue };
type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject;

type ThreadSelection = {
  id?: string;
  mode?: "new" | "continue";
};

type RunStep = {
  id: string;
  title: string;
  input: string;
  plugins: string[];
  expectedThreadKind: "gm" | "character";
  expectedPlugins: string[];
  thread?: ThreadSelection;
  validateFinal?: (finalResponse: string) => void;
};

type RunResponse = {
  runId: string;
  status: string;
  pluginContext: {
    key: string;
    plugins: string[];
  };
  thread: {
    id: string;
    kind: "gm" | "character";
  };
};

type PublicRun = RunResponse & {
  finalResponse: string | null;
  error: string | null;
};

const baseUrl = resolvePreviewCodexGateway(requiredEnv("E2E_BASE_URL"));
const pollAttempts = parsePositiveInt(process.env.E2E_POLL_ATTEMPTS) ?? 72;
const pollIntervalMs = parsePositiveInt(process.env.E2E_POLL_INTERVAL_MS) ?? 5_000;
const executionId = randomUUID();

const canonicalTownPrecondition: RunStep = {
  id: "canonical-town-precondition",
  title: "canonical save town-state precondition",
  input:
    "Prepare this E2E user for a fresh adventure. Read the canonical save through Engine MCP. Do not start or resume an adventure. If an adventure is active and no battle is active, use one Return Scroll through the deterministic adventure.return command. If no save is initialized or the save is already in town, do not mutate it. If a battle is active, report the blocked setup without claiming success. Only after the save is in town or remains uninitialized, finish with E2E_TOWN_READY as the final non-empty line.",
  plugins: ["anify-gm"],
  expectedThreadKind: "gm",
  expectedPlugins: ["anify-gm"],
  thread: { mode: "new" },
  validateFinal: (finalResponse) => {
    assert.equal(finalResponse.trim().split(/\r?\n/u).at(-1), "E2E_TOWN_READY");
  },
};

const soloGmFirst: RunStep = {
  id: "solo-gm-first-turn",
  title: "solo GM first adventure turn",
  input:
    'Start a concise solo adventure. Commit the one-time opening through Engine MCP without a D20 roll, then end with exactly [CHOICES: ["Option 1","Option 2","Option 3"]] on its own line.',
  plugins: ["anify-gm"],
  expectedThreadKind: "gm",
  expectedPlugins: ["anify-gm"],
  thread: { mode: "new" },
  validateFinal: (finalResponse) => {
    assertWebAdventureOutput(finalResponse, { checkCard: "forbidden" });
  },
};

const privateCharacterFirst: RunStep = {
  id: "private-character-first-turn",
  title: "private Lynn character chat first turn",
  input:
    "Private chat as Lynn. Reply in persona and remember that this cloud E2E user likes jasmine tea.",
  plugins: ["anify-lynn"],
  expectedThreadKind: "character",
  expectedPlugins: ["anify-lynn"],
  validateFinal: (finalResponse) => {
    assertContainsAny(finalResponse, ["Lynn", "jasmine", "tea"]);
  },
};

const partyAdventureFirst: RunStep = {
  id: "party-adventure-first-turn",
  title: "GM plus Lynn and Lyra party adventure turn",
  input:
    'Start a concise party adventure with Lynn and Lyra. Commit the one-time opening through Engine MCP without a D20 roll, include both characters in persona, then end with exactly [CHOICES: ["Option 1","Option 2","Option 3"]] on its own line.',
  plugins: ["anify-gm", "anify-lynn", "anify-lyra"],
  expectedThreadKind: "gm",
  expectedPlugins: ["anify-gm", "anify-lynn", "anify-lyra"],
  thread: { mode: "new" },
  validateFinal: (finalResponse) => {
    assertContainsAny(finalResponse, ["Lynn"]);
    assertContainsAny(finalResponse, ["Lyra"]);
    assertWebAdventureOutput(finalResponse, { checkCard: "forbidden" });
  },
};

const groupChat: RunStep = {
  id: "character-group-chat",
  title: "Lynn and Lyra character group chat",
  input:
    "Group chat as Lynn and Lyra. Have both characters reply by name about the cloud E2E user's tea preference. Do not run GM adventure rules.",
  plugins: ["anify-lynn", "anify-lyra"],
  expectedThreadKind: "character",
  expectedPlugins: ["anify-lynn", "anify-lyra"],
  validateFinal: (finalResponse) => {
    assertContainsAny(finalResponse, ["Lynn"]);
    assertContainsAny(finalResponse, ["Lyra"]);
    assertContainsAny(finalResponse, ["tea", "jasmine"]);
  },
};

async function main(): Promise<void> {
  console.log(`[e2e-cloud] base URL: ${baseUrl}`);
  await assertAuthBoundary();

  const bearerToken = await resolveFirebaseBearerToken();
  console.log("[e2e-cloud] Firebase bearer token resolved");
  await assertReady(bearerToken);
  await resetPreviewSave(bearerToken);

  const precondition = await runStep(bearerToken, canonicalTownPrecondition, true);
  const soloGm = await runStep(bearerToken, {
    ...soloGmFirst,
    thread: { id: precondition.thread.id },
  });
  await runStep(bearerToken, {
    id: "solo-gm-resolution-turn",
    title: "solo GM action resolution turn",
    input:
      "I choose option 1 and investigate the strange trail. Resolve the D20 check through Engine MCP, persist the save, and continue the scene.",
    plugins: soloGmFirst.plugins,
    expectedThreadKind: "gm",
    expectedPlugins: soloGmFirst.expectedPlugins,
    thread: { id: soloGm.thread.id },
    validateFinal: (finalResponse) => {
      assertContainsAny(finalResponse, ["trail", "consequence", "result"]);
      assertWebAdventureOutput(finalResponse, { checkCard: "required" });
    },
  });
  await runStep(bearerToken, {
    id: "solo-gm-return-to-town",
    title: "solo GM deterministic Return Scroll",
    input:
      "Use one Return Scroll now through the deterministic Engine adventure.return command. Confirm the successful return to town and emit the exact ADVENTURE_END retreat marker.",
    plugins: soloGmFirst.plugins,
    expectedThreadKind: "gm",
    expectedPlugins: soloGmFirst.expectedPlugins,
    thread: { id: soloGm.thread.id },
    validateFinal: (finalResponse) => {
      assertContainsAny(finalResponse, ["return", "town", "Return Scroll"]);
      assertWebAdventureEndOutput(finalResponse, "retreat");
    },
  });

  await runStep(bearerToken, privateCharacterFirst);
  await runStep(bearerToken, {
    id: "private-character-memory-recall",
    title: "private Lynn memory recall turn",
    input: "What durable preference did I ask you to remember? Stay in persona.",
    plugins: privateCharacterFirst.plugins,
    expectedThreadKind: "character",
    expectedPlugins: privateCharacterFirst.expectedPlugins,
    validateFinal: (finalResponse) => {
      assertContainsAny(finalResponse, ["jasmine", "tea"]);
    },
  });

  await runStep(bearerToken, partyAdventureFirst);
  await runStep(bearerToken, groupChat);

  console.log("[e2e-cloud] codex-shell cloud E2E completed successfully");
}

async function resetPreviewSave(token: string): Promise<void> {
  const response = await fetch(previewPlayerSaveUrl(), {
    method: "DELETE",
    headers: {
      authorization: `Bearer ${token}`,
      "idempotency-key": `${executionId}-reset-preview-save`,
    },
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Preview save reset failed (${response.status}): ${text}`);
  }
  const body = expectJsonObject(parseJson(text), "Preview save reset must return an object");
  assert.equal(body.initialized, false);
  assert.equal(body.record, null);
  console.log("[e2e-cloud] Preview save reset completed");
}

async function assertReady(token: string): Promise<void> {
  const health = await fetchJson("/health");
  assert.equal(health.status, 200);
  assert.equal(expectJsonObject(health.data, "/health must return an object").ok, true);

  const ready = await fetchJson("/ready", { headers: { authorization: `Bearer ${token}` } });
  assert.equal(ready.status, 200);
  const readyBody = expectJsonObject(ready.data, "/ready must return an object");
  assert.equal(readyBody.ok, true);
  const availablePlugins = expectJsonArray(readyBody.availablePlugins, "/ready must return availablePlugins");
  for (const plugin of ["anify-gm", "anify-lynn", "anify-lyra"]) {
    assert.ok(availablePlugins.includes(plugin), `/ready must expose ${plugin}`);
  }
  console.log("[e2e-cloud] health and ready checks passed");
}

async function assertAuthBoundary(): Promise<void> {
  const response = await fetchJsonRaw("/v1/runs", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "unauthenticated-e2e" },
    body: JSON.stringify({ input: "hello", plugins: ["anify-gm"] }),
  });
  assert.equal(response.status, 401);
  const body = expectJsonObject(response.data, "unauthenticated run must return an object");
  assert.equal(body.code, "ANIFY_LOGIN_REQUIRED");
  console.log("[e2e-cloud] unauthenticated run is rejected");
}

async function runStep(token: string, step: RunStep, cancelExistingRun = false): Promise<PublicRun> {
  console.log(`[e2e-cloud] starting ${step.id}: ${step.title}`);
  const body = buildRunBody(step);
  const createRequest: RequestInit = {
    method: "POST",
    headers: withAuthJsonHeaders(token, `${executionId}-${step.id}`),
    body: JSON.stringify(body),
  };
  let createdResponse = await fetchJsonRaw("/v1/runs", createRequest);
  if (cancelExistingRun && createdResponse.status === 409) {
    const conflict = expectJsonObject(createdResponse.data, `${step.id} conflict must return an object`);
    if (conflict.code === "THREAD_RUN_ACTIVE") {
      const activeRunId = expectStringField(conflict, "runId", `${step.id} conflict must return runId`);
      await cancelRunAndWait(token, activeRunId);
      createdResponse = await fetchJsonRaw("/v1/runs", createRequest);
    }
  }
  if (createdResponse.status < 200 || createdResponse.status >= 300) {
    throw new Error(`POST /v1/runs failed (${createdResponse.status}): ${createdResponse.text}`);
  }
  assert.equal(createdResponse.status, 202);
  const created = parseRunResponse(createdResponse.data, `${step.id} create response`);
  assertPluginContext(created, step);

  const completed = await waitForRun(token, created.runId);
  assert.equal(completed.status, "completed", `${step.id} must complete`);
  assertPluginContext(completed, step);
  const finalResponse = completed.finalResponse ?? "";
  assert.ok(finalResponse.trim().length > 0, `${step.id} must produce a final response`);
  step.validateFinal?.(finalResponse);

  const events = await readRunEvents(token, created.runId);
  assert.ok(events.includes("run.started"), `${step.id} must emit run.started`);
  assert.ok(events.includes("run.completed"), `${step.id} must emit run.completed`);
  console.log(`[e2e-cloud] completed ${step.id}`);
  return completed;
}

async function cancelRunAndWait(token: string, runId: string): Promise<void> {
  const cancelled = await fetchJson(`/v1/runs/${encodeURIComponent(runId)}/cancel`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(cancelled.status, 200, `stale run ${runId} cancellation must be accepted`);

  for (let attempt = 1; attempt <= pollAttempts; attempt += 1) {
    await sleep(pollIntervalMs);
    const response = await fetchJson(`/v1/runs/${encodeURIComponent(runId)}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    const run = parsePublicRun(response.data, `stale run ${runId}`);
    if (run.status === "completed" || run.status === "failed" || run.status === "cancelled") {
      console.log(`[e2e-cloud] cleared stale run ${runId}: ${run.status}`);
      return;
    }
  }

  throw new Error(`Stale run ${runId} did not reach a terminal state after cancellation`);
}

function buildRunBody(step: RunStep): JsonObject {
  const body: JsonObject = {
    input: step.input,
    plugins: step.plugins,
  };
  if (step.thread) {
    body.thread = step.thread;
  }
  return body;
}

async function waitForRun(token: string, runId: string): Promise<PublicRun> {
  for (let attempt = 1; attempt <= pollAttempts; attempt += 1) {
    await sleep(pollIntervalMs);
    const response = await fetchJson(`/v1/runs/${encodeURIComponent(runId)}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    const run = parsePublicRun(response.data, `run ${runId}`);
    console.log(`[e2e-cloud] poll ${runId} attempt ${attempt}: ${run.status}`);
    if (run.status === "completed") {
      return run;
    }
    if (run.status === "failed" || run.status === "cancelled") {
      const events = await readRunEvents(token, runId).catch(() => []);
      throw new Error(
        `Run ${runId} ended as ${run.status}: ${run.error ?? "unknown error"}; events=${events.join(",")}`,
      );
    }
  }

  throw new Error(`Run ${runId} did not finish after ${pollAttempts} polls`);
}

async function readRunEvents(token: string, runId: string): Promise<string[]> {
  const response = await fetch(apiUrl(`/v1/runs/${encodeURIComponent(runId)}/events`), {
    headers: { authorization: `Bearer ${token}` },
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`GET run events failed (${response.status}): ${text}`);
  }
  const eventTypes: string[] = [];
  for (const line of text.split(/\r?\n/u)) {
    if (line.startsWith("event: ")) {
      eventTypes.push(line.slice("event: ".length));
    }
  }
  return eventTypes;
}

async function resolveFirebaseBearerToken(): Promise<string> {
  const staticToken = process.env.E2E_FIREBASE_TOKEN?.trim();
  if (staticToken) {
    return staticToken;
  }

  const apiKey = process.env.E2E_FIREBASE_API_KEY?.trim();
  const email = process.env.E2E_FIREBASE_EMAIL?.trim();
  const password = process.env.E2E_FIREBASE_PASSWORD?.trim();
  if (!apiKey || !email || !password) {
    throw new Error(
      "Missing Firebase E2E auth. Set E2E_FIREBASE_TOKEN or E2E_FIREBASE_API_KEY/E2E_FIREBASE_EMAIL/E2E_FIREBASE_PASSWORD.",
    );
  }

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Firebase sign-in failed (${response.status}): ${text}`);
  }
  const body = expectJsonObject(parseJson(text), "Firebase sign-in must return an object");
  return expectStringField(body, "idToken", "Firebase sign-in must return idToken");
}

async function fetchJson(
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; data: JsonValue; text: string }> {
  const result = await fetchJsonRaw(path, init);
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`${init.method ?? "GET"} ${path} failed (${result.status}): ${result.text}`);
  }
  return result;
}

async function fetchJsonRaw(
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; data: JsonValue; text: string }> {
  const response = await fetch(apiUrl(path), init);
  const text = await response.text();
  return {
    status: response.status,
    data: parseJson(text),
    text,
  };
}

function parseJson(text: string): JsonValue {
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as JsonValue;
  } catch {
    return text;
  }
}

function parseRunResponse(value: JsonValue, label: string): RunResponse {
  const body = expectJsonObject(value, `${label} must return an object`);
  const pluginContext = expectJsonObject(body.pluginContext, `${label} must return pluginContext`);
  const thread = expectJsonObject(body.thread, `${label} must return thread`);
  return {
    runId: expectStringField(body, "runId", `${label} must return runId`),
    status: expectStringField(body, "status", `${label} must return status`),
    pluginContext: {
      key: expectStringField(pluginContext, "key", `${label} must return pluginContext.key`),
      plugins: expectStringArray(pluginContext.plugins, `${label} must return pluginContext.plugins`),
    },
    thread: {
      id: expectStringField(thread, "id", `${label} must return thread.id`),
      kind: expectThreadKind(thread.kind, `${label} must return thread.kind`),
    },
  };
}

function parsePublicRun(value: JsonValue, label: string): PublicRun {
  const parsed = parseRunResponse(value, label);
  const body = expectJsonObject(value, `${label} must return an object`);
  const finalResponse = body.finalResponse;
  const error = body.error;
  return {
    ...parsed,
    finalResponse: finalResponse === null ? null : expectStringValue(finalResponse, `${label} finalResponse`),
    error: error === null ? null : expectStringValue(error, `${label} error`),
  };
}

function assertPluginContext(run: RunResponse, step: RunStep): void {
  assert.equal(run.thread.kind, step.expectedThreadKind, `${step.id} must use ${step.expectedThreadKind} thread`);
  assert.deepEqual(run.pluginContext.plugins, step.expectedPlugins, `${step.id} must resolve expected plugins`);
}

function assertContainsAny(finalResponse: string, terms: string[]): void {
  const normalized = finalResponse.toLowerCase();
  assert.ok(
    terms.some((term) => normalized.includes(term.toLowerCase())),
    `final response must contain one of: ${terms.join(", ")}`,
  );
}

function expectJsonObject(value: JsonValue | undefined, message: string): JsonObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(message);
  }
  return value;
}

function expectJsonArray(value: JsonValue | undefined, message: string): JsonValue[] {
  if (!Array.isArray(value)) {
    throw new Error(message);
  }
  return value;
}

function expectStringField(value: JsonObject, key: string, message: string): string {
  return expectStringValue(value[key], message);
}

function expectStringValue(value: JsonValue | undefined, message: string): string {
  if (typeof value !== "string") {
    throw new Error(message);
  }
  return value;
}

function expectStringArray(value: JsonValue | undefined, message: string): string[] {
  const values = expectJsonArray(value, message);
  return values.map((item) => expectStringValue(item, message));
}

function expectThreadKind(value: JsonValue | undefined, message: string): "gm" | "character" {
  if (value !== "gm" && value !== "character") {
    throw new Error(message);
  }
  return value;
}

function withAuthJsonHeaders(token: string, idempotencyKey: string): HeadersInit {
  return {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
    "idempotency-key": idempotencyKey,
  };
}

function apiUrl(path: string): URL {
  return new URL(path.replace(/^\//u, ""), baseUrl);
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required and must target the Web codex-shell gateway.`);
  }
  return value;
}

function parsePositiveInt(raw: string | undefined): number | null {
  if (!raw) {
    return null;
  }
  const value = Number.parseInt(raw, 10);
  return Number.isInteger(value) && value > 0 ? value : null;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  console.error(`[e2e-cloud] FAILED\n${message}`);
  process.exit(1);
});
