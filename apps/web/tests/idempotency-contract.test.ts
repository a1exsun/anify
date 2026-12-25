import assert from "node:assert/strict";
import test from "node:test";

import { createIdempotencyKey } from "../src/lib/idempotency.ts";

test("Browser mutation idempotency keys satisfy the Engine safe ASCII contract", () => {
  const first = createIdempotencyKey("game dispatch");
  const second = createIdempotencyKey("game dispatch");
  assert.match(first, /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/u);
  assert.notEqual(first, second);
});
