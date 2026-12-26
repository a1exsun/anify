import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import * as functions from "./index.ts";

test("exports only the account API and the Stripe webhook, with the deployed settings", () => {
  assert.deepEqual(Object.keys(functions).sort(), ["api", "stripeBillingWebhook"]);

  const { api, stripeBillingWebhook } = functions;

  assert.deepEqual(api.__endpoint.region, ["us-central1"]);
  assert.deepEqual(stripeBillingWebhook.__endpoint.region, ["us-central1"]);
  assert.equal(api.__endpoint.maxInstances, 10);
  assert.equal(api.__endpoint.concurrency, 80);
  assert.equal(api.__endpoint.availableMemoryMb, 512);
  assert.equal(api.__endpoint.timeoutSeconds, 540);
  // Only the webhook may read the Stripe secrets.
  assert.deepEqual(api.__endpoint.secretEnvironmentVariables ?? [], []);
  assert.deepEqual(
    stripeBillingWebhook.__endpoint.secretEnvironmentVariables?.map(({ key }) => key),
    ["STRIPE_BILLING_API_KEY", "STRIPE_BILLING_WEBHOOK_SECRET"],
  );
});

test("Firestore declares the index of the usage history", () => {
  const { indexes } = JSON.parse(readFileSync(new URL("../firestore.indexes.json", import.meta.url), "utf8")) as {
    indexes: unknown[];
  };

  assert.deepEqual(indexes, [
    {
      collectionGroup: "tokenUsageEvents",
      queryScope: "COLLECTION",
      fields: [
        { fieldPath: "userId", order: "ASCENDING" },
        { fieldPath: "createdAt", order: "DESCENDING" },
      ],
    },
  ]);
});
