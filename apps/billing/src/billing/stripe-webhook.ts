import * as logger from "firebase-functions/logger";
import type Stripe from "stripe";

import { applyStripeEvent, hasProcessedStripeEvent } from "./service.ts";

export interface StripeWebhookConfig {
  /** Holds a restricted key with Invoices: Read, used only to map refunded charges to invoices. */
  stripe: Stripe;
  webhookSecret: string;
}

/** Structural so both the Functions (express 4) and app (express 5) response types fit. */
interface JsonResponse {
  status: (code: number) => { json: (body: unknown) => unknown };
}

/** POST /stripeBillingWebhook: the only path that grants or revokes paid quota. */
export async function handleStripeWebhook(
  // Structural: Firebase sets rawBody on every HTTPS request, but express' Request type does not declare it.
  req: { header: (name: string) => string | undefined; method: string; rawBody?: Buffer },
  res: JsonResponse,
  config: StripeWebhookConfig,
): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({ error: "method-not-allowed" });

    return;
  }

  const { stripe } = config;
  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(
      req.rawBody ?? "",
      req.header("stripe-signature") ?? "",
      config.webhookSecret,
    );
  } catch (error) {
    logger.warn("[stripeWebhook] Rejected event with invalid signature", (error as Error).message);
    res.status(400).json({ error: "invalid-signature" });

    return;
  }

  let refundedInvoiceIds: string[] = [];

  if (event.type === "charge.refunded" && event.data.object.refunded) {
    if (await hasProcessedStripeEvent(event.id)) {
      res.status(200).json({ duplicate: true, received: true });

      return;
    }

    refundedInvoiceIds = await listPaidInvoiceIds(stripe, event.data.object);
  }

  const result = await applyStripeEvent(event, refundedInvoiceIds).catch((error: unknown) => {
    // The runtime answers 500 but prints the error without a severity, so no alert on errors would see it.
    logger.error("[stripeWebhook] Event failed, Stripe retries it", { error: String(error), id: event.id, type: event.type });
    throw error;
  });

  if (result.outcome.action === "manual_review" && !result.duplicate) {
    logger.error("[stripeWebhook] Event needs a manual review", { id: event.id, type: event.type, ...result });
  } else {
    logger.info("[stripeWebhook] Processed event", { id: event.id, type: event.type, ...result });
  }

  res.status(200).json({ duplicate: result.duplicate, received: true });
}

// Since API 2025-03-31.basil a Charge no longer carries `invoice`; resolve it via InvoicePayments.
async function listPaidInvoiceIds(stripe: Stripe, charge: Stripe.Charge): Promise<string[]> {
  const paymentIntent = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;

  if (!paymentIntent) {
    return [];
  }

  const invoiceIds: string[] = [];

  for await (const payment of stripe.invoicePayments.list({
    payment: { payment_intent: paymentIntent, type: "payment_intent" },
    status: "paid",
  })) {
    invoiceIds.push(typeof payment.invoice === "string" ? payment.invoice : (payment.invoice.id ?? ""));
  }

  return invoiceIds.filter(Boolean);
}
