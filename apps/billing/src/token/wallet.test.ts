import assert from "node:assert/strict";
import test from "node:test";

import { createTokenWallet } from "./wallet.ts";

test("createTokenWallet returns the complete canonical wallet schema", () => {
  const wallet = createTokenWallet("user-1", new Date("2026-07-19T00:00:00.000Z"));

  assert.deepEqual(Object.keys(wallet).sort(), [
    "createdAt",
    "hardLimitUsd",
    "lifetimeUsedTokens",
    "lifetimeUsedUsd",
    "softLimitUsd",
    "topupBalanceTokens",
    "updatedAt",
    "userId",
  ]);
  assert.equal(wallet.topupBalanceTokens, 5000);
  assert.equal(wallet.userId, "user-1");
});
