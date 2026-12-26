import assert from "node:assert/strict";
import test from "node:test";

import { resolveAllowedOrigin } from "./cors.ts";

test("resolveAllowedOrigin allows exactly the configured origins, and localhost only when it is one of them", () => {
  const configured = "https://app.anify.local, https://preview.anify.local";

  assert.equal(resolveAllowedOrigin("https://app.anify.local", configured), "https://app.anify.local");
  assert.equal(resolveAllowedOrigin("https://preview.anify.local", configured), "https://preview.anify.local");
  for (const origin of ["https://evil.example", "http://127.0.0.1:5173", undefined]) {
    assert.equal(resolveAllowedOrigin(origin, configured), false);
  }

  assert.equal(resolveAllowedOrigin("http://127.0.0.1:5173", "http://127.0.0.1:5173"), "http://127.0.0.1:5173");
});
