import assert from "node:assert/strict";
import test from "node:test";

import { resolveAllowedOrigin } from "./cors.ts";

test("resolveAllowedOrigin allows configured production origins", () => {
  const origin = resolveAllowedOrigin("https://app.anify.local", "https://app.anify.local,https://preview.anify.local");

  assert.equal(origin, "https://app.anify.local");
});

test("resolveAllowedOrigin rejects unconfigured origins", () => {
  const origin = resolveAllowedOrigin("https://evil.example", "https://app.anify.local");

  assert.equal(origin, false);
});

test("resolveAllowedOrigin allows localhost only when explicitly configured", () => {
  assert.equal(resolveAllowedOrigin("http://127.0.0.1:5173", "http://127.0.0.1:5173"), "http://127.0.0.1:5173");
  assert.equal(resolveAllowedOrigin("http://127.0.0.1:5173", "https://app.anify.local"), false);
});
