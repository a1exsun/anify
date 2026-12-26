import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { Timestamp } from "firebase-admin/firestore";

import { db } from "../firebaseAdmin.ts";

import { getOrCreateWallet, getUsageSummary } from "./service.ts";
import { createTokenWallet } from "./wallet.ts";

test("createTokenWallet returns the complete canonical wallet schema", () => {
  const now = new Date("2026-07-19T00:00:00.000Z");

  assert.deepEqual(createTokenWallet("user-1", now), {
    createdAt: Timestamp.fromDate(now),
    hardLimitUsd: 10,
    lifetimeUsedTokens: 0,
    lifetimeUsedUsd: 0,
    softLimitUsd: null,
    topupBalanceTokens: 5000,
    updatedAt: Timestamp.fromDate(now),
    userId: "user-1",
  });
});

const CONFIG = { plans: { free: { priceId: null, tokensPerPeriod: 10 } } };

test("a first visit without billing/config fails and leaves the free tier for the next one", async () => {
  const uid = randomUUID();

  await db.doc("billing/config").delete();
  await assert.rejects(getUsageSummary(uid), /no valid free plan/u);
  assert.equal((await db.doc(`tokenWallets/${uid}`).get()).exists, false);
  await db.doc("billing/config").set(CONFIG);
  assert.equal((await getUsageSummary(uid)).entitlement.monthlyRemainingTokens, 10);
});

test("a slower first request keeps the wallet that a faster one created", async (t) => {
  const uid = randomUUID();
  const wallet = db.doc(`tokenWallets/${uid}`);

  await db.doc("billing/config").set(CONFIG);
  // The faster request finishes between the first look of the slower one and its write.
  const runTransaction = db.runTransaction.bind(db);
  let raced = false;

  t.mock.method(db, "runTransaction", async (...args: Parameters<typeof db.runTransaction>) => {
    if (!raced) {
      raced = true;
      await wallet.set({ ...createTokenWallet(uid), lifetimeUsedTokens: 777 });
    }

    return await runTransaction(...args);
  });
  assert.equal((await getOrCreateWallet(uid)).lifetimeUsedTokens, 777);
  assert.equal((await wallet.get()).get("lifetimeUsedTokens"), 777);
});
