import assert from "node:assert/strict";
import test from "node:test";

import { AuthHttpError, extractBearerToken } from "./auth.ts";

test("extractBearerToken rejects missing Authorization header", () => {
  assert.throws(
    () => extractBearerToken({ headers: {} }),
    (error) => error instanceof AuthHttpError && error.status === 401 && error.code === "unauthorized",
  );
});

test("extractBearerToken rejects an empty bearer token", () => {
  assert.throws(
    () => extractBearerToken({ headers: { authorization: "Bearer   " } }),
    (error) => error instanceof AuthHttpError && error.status === 401 && error.code === "unauthorized",
  );
});

test("extractBearerToken trims a valid bearer token", () => {
  assert.equal(extractBearerToken({ headers: { authorization: "Bearer token-123  " } }), "token-123");
});

test("extractBearerToken accepts capitalized Express authorization header key", () => {
  assert.equal(extractBearerToken({ headers: { Authorization: "Bearer token-abc" } }), "token-abc");
});
