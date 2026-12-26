/**
 * Firebase Functions Entry Point
 *
 * This file exports the unified 'api' function with Express routing.
 */

import cors from "cors";
import express from "express";
import { defineSecret } from "firebase-functions/params";
import { setGlobalOptions } from "firebase-functions/v2";
import { onRequest } from "firebase-functions/v2/https";
import Stripe from "stripe";

import { handleStripeWebhook } from "./billing/stripe-webhook.ts";
import { getAccountUsageEventsHandler, getAccountUsageSummaryHandler } from "./handlers/account.ts";
import { redeemCodeHandler } from "./handlers/redemption.ts";
import { buildCorsOptions } from "./security/cors.ts";

// Global options for v2 functions
setGlobalOptions({
  maxInstances: 10,
  region: "us-central1",
});

// ============================================================================
// UNIFIED API (Recommended)
// ============================================================================

const app = express();

const corsOptions = buildCorsOptions();

app.use(cors(corsOptions));

// JSON body parser
app.use(express.json());

// API Routes
app.get("/account/usage/summary", getAccountUsageSummaryHandler);
app.get("/account/usage/events", getAccountUsageEventsHandler);
app.post("/account/billing/redeem-code", redeemCodeHandler);

// Health check endpoint
app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: "Not Found",
    message: `Route ${req.method} ${req.path} not found`,
  });
});

// Export unified API function (v2)
export const api = onRequest(
  {
    concurrency: 80, // Multi-concurrency for better performance
    cors: false,
    memory: "512MiB",
    timeoutSeconds: 540,
  },
  app,
);

// Stripe quota webhook: the only path that grants or revokes paid quota. It alone holds the Stripe secrets.
const STRIPE_BILLING_API_KEY = defineSecret("STRIPE_BILLING_API_KEY");
const STRIPE_BILLING_WEBHOOK_SECRET = defineSecret("STRIPE_BILLING_WEBHOOK_SECRET");

export const stripeBillingWebhook = onRequest(
  { cors: false, secrets: [STRIPE_BILLING_API_KEY, STRIPE_BILLING_WEBHOOK_SECRET] },
  async (req, res) => {
    await handleStripeWebhook(req, res, {
      stripe: new Stripe(STRIPE_BILLING_API_KEY.value()),
      webhookSecret: STRIPE_BILLING_WEBHOOK_SECRET.value(),
    });
  },
);
