import assert from "node:assert/strict";
import test from "node:test";

import { extractBearerToken } from "./auth.ts";

test("extractBearerToken refuses a request without a bearer token, also when it names a user", () => {
  for (const headers of [
    {},
    { authorization: "Bearer   " },
    { authorization: "Basic token-123" },
    { "x-user-id": "spoofed-user" },
  ]) {
    assert.throws(() => extractBearerToken({ headers }), {
      code: "unauthorized",
      message: "Missing bearer token.",
      status: 401,
    });
  }
});

test("extractBearerToken takes only the trimmed token, whatever the case of the header name", () => {
  const headers = { "authorization": "Bearer token-123  ", "x-user-id": "spoofed-user" };

  assert.equal(extractBearerToken({ headers }), "token-123");
  assert.equal(extractBearerToken({ headers: { Authorization: "Bearer token-abc" } }), "token-abc");
});
