import assert from "node:assert/strict";
import test from "node:test";

import { extractBearerToken } from "../security/auth.ts";

test("user-facing handlers do not accept x-user-id as authentication", () => {
  assert.throws(() => extractBearerToken({ headers: { "x-user-id": "spoofed-user" } }), /Missing bearer token/u);
});

test("user-facing handlers use Authorization bearer token as the only user credential", () => {
  assert.equal(
    extractBearerToken({
      headers: {
        "authorization": "Bearer firebase-id-token",
        "x-user-id": "spoofed-user",
      },
    }),
    "firebase-id-token",
  );
});
