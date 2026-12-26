# Stripe subscription billing

Subscriptions are sold through Stripe Checkout using the official Firebase extension
**Run Payments with Stripe** (`invertase/firestore-stripe-payments`). Quota is granted and taken
back only by the Functions in this folder. Clients can only read and display it.

> **Platform risk:** the extensions.dev listing says Firebase Extensions shut down on
> **2027-03-31**. A small checkout endpoint would have to replace the checkout session and the
> subscription mirror by then. `stripeBillingWebhook` already owns all quota logic.

## How it fits together

| Piece | Owner | What it does |
| --- | --- | --- |
| `billing/config` | Operators (console or admin script) | Tier catalog: Stripe price ids, copy, tokens per period. Web reads it. Functions read it. |
| `customers/{uid}/checkout_sessions/{id}` | Web creates; the extension fills `url` / `error` | Starts a Stripe Checkout session. |
| `customers/{uid}`, `customers/{uid}/subscriptions/{id}` | Extension | Stripe customer link (`stripeId`) and subscription mirror. Used for display only. |
| `stripeBillingWebhook` (Function) | This repo | Verifies Stripe signatures and grants or revokes quota. Idempotent per Stripe event id. |
| `stripeWebhookEvents/{eventId}` | This repo | Idempotency ledger. Each event's outcome is written in the same transaction as its effects. |
| `users/{uid}/entitlementPeriods/{periodId}` | This repo | The same period collection the redemption-code flow uses. Stripe periods use the id `stripe_{invoiceId}`; the free tier uses `free_signup`. |
| `tokenWallets/{uid}` | This repo | Untouched by billing. The account summary derives the active period from `entitlementPeriods`, so a revoked period (its `periodEnd` set to the revocation time) simply stops being active. |
| Free tier | This repo | Granted once per uid (`free_signup`) when the user's token wallet is first created, by the usage summary or the first redemption. No Auth trigger. |

### Why a separate webhook instead of a Firestore trigger on extension writes

- **Stripe event id idempotency.** Firestore triggers on extension documents never see the Stripe
  event id, so they could only deduplicate on document ids.
- **Refunds.** The extension does not mirror refunds. A Firestore trigger would have nothing to
  react to, so a refund could not take quota back.
- **Trust boundary.** The quota path verifies Stripe's signature itself. It does not depend on the
  extension's internal document layout, which can change between extension versions and goes away
  with the 2027 shutdown.

The cost is a second Stripe webhook endpoint with its own signing secret.

## Extension install parameters

Install from the Firebase console (Extensions → Run Payments with Stripe). Every value below is
entered in the extension configuration. None of them goes into this repository.

| Param | Value | Notes |
| --- | --- | --- |
| `LOCATION` | `us-central1` | Same region as the other Functions. Cannot be changed after install. |
| `PRODUCTS_COLLECTION` | `products` | Unused by the app. Plans come from `billing/config`. Clients get no read access. |
| `CUSTOMERS_COLLECTION` | `customers` | Must match `firestore.rules` and `stripeBillingWebhook`. |
| `STRIPE_CONFIG_COLLECTION` | `configuration` (default) | Unused. |
| `SYNC_USERS_ON_CREATE` | `Do not sync` | The Stripe customer is created on the first checkout. |
| `DELETE_STRIPE_CUSTOMERS` | `Do not delete` | Billing records outlive account deletion. Revisit together with the account-deletion policy. |
| `STRIPE_API_KEY` | Restricted key (`rk_test_…` in test mode, `rk_live_…` in live mode) | Permissions are listed below. |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` from the extension endpoint | Leave it blank at install. Add it after the endpoint exists. |
| `CREATE_CHECKOUT_SESSION_MIN_INSTANCES` | `0` | |

> **Reconfiguring from the CLI:** write every secret param as
> `projects/<project-number>/secrets/<name>/versions/<n>`, using the project **number**,
> not the project id. The extensions backend stores secret
> paths by project number. A path written with the project id looks like a changed value, so the
> backend **destroys the old secret version** a few minutes after the reconfigure, and new function
> instances then fail to start. This applies to secret params you did not mean to change, too.

### Extension restricted key (`STRIPE_API_KEY`)

| Resource | Access | Why |
| --- | --- | --- |
| Checkout Sessions | Write | Creates the session. |
| Subscriptions | Write | The extension docs only ask for Read, which is enough if nothing else needs Write. |
| Customers | Write | The extension creates the Stripe customer on the first checkout. Without it, checkout fails. |
| Prices | Read | The extension reads the price when it mirrors subscriptions. |
| Products | Read | Read only. |
| Everything else | None | The Customer portal is not used, so it gets no access. |

### Extension webhook endpoint

URL: the deployed `ext-firestore-stripe-payments-handleWebhookEvents` function URL, shown in the
extension's details page.

**API version:** `2022-11-15`. The extension's Stripe SDK is pinned to that version, and its
`invoice.paid` handler reads `invoice.subscription`, which newer API versions no longer send. Set
it explicitly when you create the endpoint, because the account default is newer.

Events, and nothing else:

- `checkout.session.completed`: this is where the extension writes the subscription document for
  subscription-mode checkouts.
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`

The extension docs also list `product.*`, `price.*`, `payment_intent.*` and
`customer.subscription.created`. They are deliberately left out. The app reads plans from
`billing/config`, not from the extension's product mirror. It sells no one-time payments. The
subscription document is already written on `checkout.session.completed`.

## Quota webhook: `stripeBillingWebhook`

URL: `https://us-central1-<project-id>.cloudfunctions.net/stripeBillingWebhook`

Register it as a **separate** Stripe webhook endpoint with:

- **API version:** `2026-11-18.endive`. This is the version `stripe@23.2.0` is built for. The
  handler reads `invoice.parent.subscription_details` and `line.pricing.price_details`, which only
  exist in API versions 2025-03-31.basil and later.
- **Events:**
  - `invoice.paid`: grants the period for the first and every renewal invoice.
  - `customer.subscription.deleted`: revokes unused quota when a subscription ends early.
  - `charge.refunded`: revokes unused quota after a full refund and flags partial refunds for review. **This event is not in the
    extension's list of four. It is required for refund clawback.** Neither the extension nor
    any of the four events reports a refund. A refund issued from the Dashboard changes neither
    the subscription nor the invoice status, so without `charge.refunded` a refunded customer
    would keep the whole period's quota. It goes only to this endpoint, so the extension endpoint
    keeps its four events.

Function secrets (Secret Manager; never committed):

```bash
firebase functions:secrets:set STRIPE_BILLING_WEBHOOK_SECRET   # whsec_… of this endpoint
firebase functions:secrets:set STRIPE_BILLING_API_KEY          # rk_… with Invoices: Read only
```

`STRIPE_BILLING_API_KEY` is used for one call only, `GET /v1/invoice_payments`. Since API version
basil a Charge no longer carries its invoice, so this call maps a refunded charge's PaymentIntent
to the invoice it paid. The key needs **Invoices: Read** and nothing else.

Only `stripeBillingWebhook` declares these secrets. The service account that runs the Functions needs
`roles/secretmanager.secretAccessor` on both, and the one that deploys needs `roles/secretmanager.viewer`.

## `billing/config` (sample with placeholders)

The document is keyed by tier id. The code reads only these fields and never hard-codes amounts.

```json
{
  "plans": {
    "free": {
      "title": "Free",
      "description": "Try Anify",
      "order": 0,
      "priceId": null,
      "overageMeteredPriceId": null,
      "multiplier": 1,
      "tokensPerPeriod": 200000
    },
    "tier10": {
      "title": "Starter",
      "description": "$10 / month (placeholder copy)",
      "order": 1,
      "priceId": "price_PLACEHOLDER_TIER10_MONTHLY",
      "overageMeteredPriceId": "price_PLACEHOLDER_TIER10_OVERAGE",
      "multiplier": 1,
      "tokensPerPeriod": 1000000
    },
    "tier30": {
      "title": "Plus",
      "description": "$30 / month (placeholder copy)",
      "order": 2,
      "priceId": "price_PLACEHOLDER_TIER30_MONTHLY",
      "overageMeteredPriceId": "price_PLACEHOLDER_TIER30_OVERAGE",
      "multiplier": 5,
      "tokensPerPeriod": 5000000
    },
    "tier100": {
      "title": "Pro",
      "description": "$100 / month (placeholder copy)",
      "order": 3,
      "priceId": "price_PLACEHOLDER_TIER100_MONTHLY",
      "overageMeteredPriceId": "price_PLACEHOLDER_TIER100_OVERAGE",
      "multiplier": 20,
      "tokensPerPeriod": 20000000
    }
  }
}
```

- `tokensPerPeriod` is the only number the server grants. `multiplier` is descriptive: the operator
  bakes it into `tokensPerPeriod` (placeholders: 1x = 1,000,000; free = 20% of one 1x period).
- `priceId: null` marks the free tier. The Firestore rules refuse to check it out.
- `previousPriceIds` is an optional list of earlier monthly prices of the tier. See [Changing a price](#changing-a-price).
- `overageMeteredPriceId` is optional: null and a missing field mean the same. When it is set, the web adds it as a second Checkout line
  item, and the rules require exactly that line.
- Prices shown to users come from `title` and `description`. The web never formats amounts.

### Changing a price

A Stripe price cannot be edited, and existing subscriptions keep renewing at the price they were bought at. An old price ID
must therefore stay in `billing/config` for as long as a subscription uses it. In one edit, write the new ID into `priceId` and
move the old one into the `previousPriceIds` of the same tier. Renewals at the old price then still grant the quota, and new
subscribers can buy only the new price.

## Billing policy

All of these rules live in `src/billing/policy.ts`.

1. **Tier → tokens:** the quota is `billing/config.plans[tier].tokensPerPeriod`. `multiplier`
   is never applied in code.
2. **Grant:** every paid subscription invoice (the first one and each renewal) grants one
   period covering the Stripe billing period. The quota resets each cycle and nothing rolls over.
   Redemption-code periods are never shifted or merged.
3. **Refund:** partial refunds require individual review. They do not change any balance,
   revoke a period, or block an invoice grant. Once the charge is fully refunded
   (`charge.refunded` event with `data.object.refunded == true`, including cumulative refunds),
   revoke all unused quota of the linked invoice period once. Used tokens are never clawed back.
4. **Cancel:** `customer.subscription.deleted` revokes the unused quota of the current Stripe
   period. With `cancel_at_period_end`, the quota is kept until the period ends, because the
   deletion fires only at the end.
5. **Plan switch / proration:** only `subscription_create` and `subscription_cycle` invoices grant
   quota. Other billing reasons are recorded and grant nothing. A renewal after a switch also lists prorations of the old period.
   They are skipped, and the matching line that ends last sets the plan and the dates. The web hides Subscribe while a
   subscription is active.
6. **Free tier:** one period of the free plan's `tokensPerPeriod` (30 days), granted once per uid
   when its token wallet is first created (usage summary or first redemption). It never goes
   through Checkout. Users who already have a wallet do not get it. Without a valid free plan in
   `billing/config`, the request fails and creates no wallet, so the next one tries again. Monthly free
   renewal is not built.
7. **Overage:** not metered. The Firebase backend has no token consumption pipeline to hook into,
   so the overage price is only attached at Checkout for later use.

### Manual reviews

Three cases change no quota and need a person: a partial refund, an invoice that is paid after its subscription was deleted, and
a full refund to a customer without a linked user. Each is recorded as `manual_review` and logged once at the level `ERROR` with the text
`Event needs a manual review`. Set up an alert for errors of `stripeBillingWebhook` in Google Cloud Logging, which also covers
the events that Stripe retries.

In the server-only `stripeWebhookEvents` collection, filter for `outcome.action == "manual_review"`.
Each document ID identifies a Stripe event, and `outcome.detail` names the case. Use `outcome.chargeId` to group refund events and check the
current charge and refund history before acting. Partial refunds skip invoice lookup, so
`outcome.userId` is null. Replays of the same event reuse its record. Distinct partial events
can arrive after a full refund. The ledger records the original decision, not the current balance
or review completion. If already fully refunded, do not deduct again. Track the manual decision
against the event ID separately.

### Event ordering and grant selection

- Deletion writes a permanent `stripeDeletedSubscriptions/{subscriptionId}` marker in the same
  transaction as revocation, even without an existing grant. Late invoices for that subscription
  cannot grant quota and are recorded for a [manual review](#manual-reviews). Scheduling cancellation alone writes no marker.
- Summaries prefer usable non-free grants over free quota, keeping chronological order within
  each group and preserving all period boundaries and balances. Exhausted totals remain visible
  when no usable grant remains.
- If a full refund arrives before its `invoice.paid`, the code writes a revoked placeholder period, so
  the late grant is skipped.
- If a customer with a `customers/{uid}` link pays an invoice that matches no plan with a valid quota, the handler logs an error,
  answers 500 and records nothing. Stripe retries for a few days, so the quota arrives after `billing/config` is repaired.
  After that, resend the event in Stripe.
- A customer without a link bought another product in the same Stripe account: invoices and deletions are ignored unless
  their price is in `billing/config`. That case answers 500, because the link is missing. Full refunds do not name a price and are
  recorded as `manual_review`. Sell other subscriptions to customers of their own: one on a linked customer fails as above.

## Next steps (not built)

- **Overage billing.** Needs a consumption pipeline first (wherever tokens are actually spent):
  record overage per period, report it to the Stripe billing meter as meter events with a
  reported watermark, and reconcile before the invoice is finalized.
- Free tier monthly renewal (a scheduled grant), plus backfill for existing accounts if wanted.
- Plan upgrades and downgrades (Customer portal or a server endpoint) and proration grants.
- `charge.dispute.created` and `radar.early_fraud_warning.created` handling.

## Testing

`node --run test` needs no Stripe account. To check a deployment in Stripe test mode:

1. Register `stripeBillingWebhook` as above and set both Function secrets.
2. Link a test uid to a test-mode Stripe customer (`customers/{uid}.stripeId`), write a
   `checkout_sessions` doc shaped like the web's, and pay on the hosted page with 4242 4242 4242 4242.
3. Check `users/{uid}/entitlementPeriods/stripe_{invoiceId}` (tier `quotaTokens`, Stripe period)
   and `stripeWebhookEvents/{eventId}`.
4. Replay: `stripe events resend evt_…` must answer `{"duplicate": true}` and grant nothing.
5. Cancel or fully refund, then check `quotaTokens == usedTokens`, `revokedReason`, and `periodEnd` set
   to the revocation time.
