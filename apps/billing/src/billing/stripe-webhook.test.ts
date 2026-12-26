import assert from "node:assert/strict";
import test from "node:test";

import { handleStripeWebhook } from "./stripe-webhook.ts";

const CONFIG = { apiKey: "rk_test_unused", webhookSecret: "whsec_test" };

function response() {
  const sent: { body?: unknown; status?: number } = {};

  return {
    res: {
      status: (code: number) => {
        sent.status = code;

        return { json: (body: unknown) => (sent.body = body) };
      },
    },
    sent,
  };
}

test("handleStripeWebhook accepts only POST", async () => {
  const { res, sent } = response();

  await handleStripeWebhook({ header: () => undefined, method: "GET", rawBody: Buffer.from("{}") }, res, CONFIG);

  assert.deepEqual(sent, { body: { error: "method-not-allowed" }, status: 405 });
});

test("handleStripeWebhook rejects an unsigned or wrongly signed event before touching Firestore", async () => {
  for (const signature of [undefined, "t=1,v1=deadbeef"]) {
    const { res, sent } = response();
    const header = (name: string) => (name === "stripe-signature" ? signature : undefined);

    await handleStripeWebhook({ header, method: "POST", rawBody: Buffer.from('{"id":"evt_1"}') }, res, CONFIG);

    assert.deepEqual(sent, { body: { error: "invalid-signature" }, status: 400 });
  }
});
