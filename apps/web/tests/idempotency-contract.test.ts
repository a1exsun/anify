import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createIdempotencyKey } from "../src/lib/idempotency.ts";

test("Browser mutation idempotency keys satisfy the Engine safe ASCII contract", () => {
  const first = createIdempotencyKey("game dispatch");
  const second = createIdempotencyKey("game dispatch");
  assert.match(first, /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/u);
  assert.notEqual(first, second);
});

test("every canonical Browser mutation sends one caller-owned Idempotency-Key", () => {
  const api = readFileSync(new URL("../src/lib/api.ts", import.meta.url), "utf8");
  const gameEngine = readFileSync(new URL("../src/hooks/useGameEngine.ts", import.meta.url), "utf8");
  const adventureEntry = readFileSync(new URL("../src/adventure-entry/useAdventureEntry.ts", import.meta.url), "utf8");
  const mediaBookmarks = readFileSync(new URL("../src/hooks/useMediaBookmarks.ts", import.meta.url), "utf8");
  const landing = readFileSync(new URL("../src/routes/landing.tsx", import.meta.url), "utf8");
  const settings = readFileSync(new URL("../src/routes/_user/settings.tsx", import.meta.url), "utf8");

  assert.match(api, /headers\['Idempotency-Key'\] = idempotencyKey/u);
  assert.match(gameEngine, /createIdempotencyKey\('game-dispatch'\)/u);
  assert.match(adventureEntry, /createIdempotencyKey\('adventure-entry'\)/u);
  assert.match(mediaBookmarks, /createIdempotencyKey\('media-bookmark'\)/u);
  assert.match(landing, /idempotencyKey: createIdempotencyKey\('save-initialize'\)/u);
  assert.match(settings, /idempotencyKey: createIdempotencyKey\('save-delete'\)/u);
});
