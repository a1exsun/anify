# Anify Billing

Firebase Functions and Firestore for accounts and billing: token usage, monthly-card redemption and Stripe subscriptions.
Web signs users in with Firebase Auth and sends its account requests to [Engine](../engine/README.md), which forwards them
here. Game saves, characters and chat belong to Engine and [codex-shell](../codex-shell/README.md).

## Functions

Both run in `us-central1` on Node 22.

- `api`
  - `GET /account/usage/summary`: the token wallet and the current entitlement. The first call creates the wallet and grants the free tier.
  - `GET /account/usage/events?limit=20&offset=0`: the usage history
  - `POST /account/billing/redeem-code`: redeems a monthly card, `{"code": "…"}`
  - `GET /health`
- `stripeBillingWebhook`: grants and revokes paid quota from signed Stripe events. See [Stripe subscriptions](docs/stripe-billing.md).

`/account/*` needs `Authorization: Bearer <Firebase ID token>`.

A redemption code is a document `redemptionCodes/{id}`, where the ID is the SHA-256 of the code in upper case without spaces,
in hexadecimal. Its field `quotaTokens` is optional and defaults to 1,000,000. A code whose value is not a positive integer is refused and stays unused. A card lasts 30 days and starts when it is redeemed, or
after the last card or paid period the user has. It runs beside the free tier. The start does not move later: when a subscription renews, the
new paid period runs at the same time as a card that was scheduled after the previous one.

Optional environment variables of `api`: `ALLOWED_CORS_ORIGINS` (comma-separated, by default only the local Web server),
`TOKEN_HARD_LIMIT_USD_DEFAULT` (10) and `MONTHLY_CARD_QUOTA_TOKENS` (1,000,000).

`storage.rules` covers the avatars that Web and Studio upload to Firebase Storage. Everything else in the bucket is closed.

## Checks

The tests, also those of `firestore.rules` and `storage.rules`, run against the Firebase emulators and need Java 25 or later. The Firebase CLI downloads the emulators on first use.
They need no Firebase or Stripe account.

```sh
corepack pnpm install --frozen-lockfile --ignore-scripts
node --run check
node --run test
node --run release
```

`release` builds `release/`, the folder that is deployed. Google's build cannot install a pnpm workspace, so the folder has its
own `package.json` and lock file, with the versions of the lock file of this repository. The command also installs the folder
the way Google's build does and loads the functions once.

## Deployment

A push to `preview` deploys through a workflow. [Deployment](docs/deployment.md) covers the first setup of your own Firebase
project and the way back to an earlier version.
