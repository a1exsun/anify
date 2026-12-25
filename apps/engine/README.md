# Anify Engine

Engine is the shared business server for the Codex plugins and Web GUI. Both MCP and Browser API
calls use the same game runtime and transactional user-state store. World metadata lives in KV,
fixed Campaign 0 media in R2, and player state in SQLite Durable Objects.

## Local development

Install the dependencies first, in this directory:

```sh
corepack pnpm install --frozen-lockfile --ignore-scripts
```

### Without Cloudflare access

Run the isolated fixture. It serves the real Worker on `http://127.0.0.1:18979` with synthetic
accounts and temporary data, and needs no login, secret or resource ID:

```sh
node --experimental-strip-types tests/helpers/local-engine.ts
```

It is for tests and direct API calls. Web cannot use it, because the two sign in with different accounts and tokens.
[Isolated local fixture](docs/companion-adventures.md#isolated-local-fixture) describes its accounts and options.

### With preview data

This is for maintainers only. Log in to a Cloudflare account that can reach the preview resources. If the login covers several
accounts, also set `CLOUDFLARE_ACCOUNT_ID`.

```sh
node_modules/.bin/wrangler login
node --run dev
```

`wrangler.jsonc` holds placeholders for the preview resource IDs. Replace `WORLD_DATA_ID_VALUE` and
`PROMPT_DB_ID_VALUE` locally and do not commit them; the deployment workflow writes them from secrets.

The local server listens on port `18787`, with its inspector on `9231`. It runs local Engine code
against preview world metadata, assets, and player state. `USER_STATE` is a remote service binding
to the preview Engine's `UserStateBinding`; its native RPC target awaits calls to the existing
DO methods within the remote invocation. Game rules and atomic transactions stay in Engine.
There is no local player-state fallback. Resetting the world through this local server resets
the authenticated account's preview state.

Media tasks also use preview state through the remote `AdventureMediaBinding` service.
Deploy preview with this entrypoint before starting local development. Set
`ANIFY_MEDIA_SIGNING_KEY` in the git-ignored `.dev.vars.local` to the same secret as preview.
`ANIFY_MEDIA_ORIGIN` points completed media links to the preview HTTPS asset gateway;
the preview DO runs generation with its existing Oiy configuration, so local development
does not need an Oiy API key or a separate media task database.

`node --run dev` first checks that Preview's contract version matches local code. A mismatch
stops startup: local gameplay uses the remote Preview DO, so deploy the matching Preview
Engine before restarting local development after a protocol or storage-contract change.

```sh
node --run check
node --run test
node --run deploy:preview
```

Use local `anify-codex-shell` on `28787` with the same model settings as Preview,
and Web on an available local Vite port. Firebase provides account authentication; gameplay
and character memory remain in Engine. Regenerate binding types with `node --run cf-typegen`
after changing Wrangler configuration.

For local E2E login, set `ANIFY_ENABLE_E2E_AUTH=1`, `ANIFY_E2E_AUTH_TOKEN=local-e2e-token` and
`ANIFY_E2E_AUTH_UID=e2e-user` in `.dev.vars.local`. Preview reads the token only from its Worker secret.

Local development shares Preview's player state. For tests that must not touch it, use the isolated
fixture described in [Companion adventures](docs/companion-adventures.md#isolated-local-fixture).

### GM commit recovery

When a GM commit is missing its Engine check or uses a different unfinished operation,
MCP returns a tool result with `isError: true` and `committed: false`. Both text content and
`structuredContent` include the error code, reason, pending state, and an `error.next_step`
with the tool, known arguments, and instructions needed to recover. The GM must complete
that step before retrying the commit. If the same rejection persists after recovery, stop
and report the blocker instead of looping or presenting uncommitted narration. Rejected
commits do not write a save or consume the operation's commit receipt.

### Admin test-save API

Complete save replacement is available only through `GET` / `PUT /api/v1/admin/players/:uid/save` in preview or
local development. A verified Firebase bearer, a Studio platform admin role and
an explicitly designated Studio test-account UID are all required. E2E auth
bypass tokens are rejected. The `STUDIO_ADMIN_ACCESS` service binding targets
Studio's private `AdminAccess` entrypoint; unavailable authorization denies access.

The read response includes `version`. PUT accepts `{ record, expectedVersion }`
and a required `Idempotency-Key`. The version is checked again on transaction
retry, so concurrent gameplay or another admin edit yields HTTP 409 rather than
silently overwriting a newer save. An identical retry with the same key replays
the original receipt, after fresh permission checks. UID must match the target;
Engine-derived projection fields are stripped before storage. Pending Engine
turn state is cleared by a successful edit, but this endpoint does not cancel
active Shell generation. Stop gameplay before editing.

Studio owns role grants and the test-account list; gameplay state remains in
Engine DO storage. Apply the Studio admin migration and deploy its `AdminAccess`
entrypoint before deploying this Engine binding. No user is promoted automatically.

## Worker secrets

Set each one with `node_modules/.bin/wrangler secret put <name> --env preview`.

| Secret | Used for |
| --- | --- |
| `OIY_API_KEY` | Calls to the image and video endpoints |
| `OIY_IMAGE_ENDPOINT` | Address of the image endpoint |
| `OIY_VIDEO_ENDPOINT` | Address of the video endpoint |
| `ANIFY_MEDIA_SIGNING_KEY` | Signs links to private media. Random, at least 32 characters |
| `ANIFY_E2E_AUTH_TOKEN` | Sign-in of the cloud smoke test. Same value as the GitHub secret `E2E_AUTH_TOKEN` |

## Adventure media MCP contract

`anify_generate_adventure_image` and `anify_generate_adventure_video` accept
`adventure_session_id`, `summary` and `prompt`. Engine validates the authenticated
player's active adventure, queues a durable media task and never changes the save.
Codex remains responsible for scene summarization; Engine does not call Codex Shell.

The result has `task_id`, `kind`, `status`, `summary`, `prompt`, `url` and `error`.
Status is `queued`, `running`, `completed` or `failed`. Read it with
`anify_adventure_media_status({task_id})` or authenticated
`GET /api/v1/adventure-media/:id`. Identical input in one adventure returns the
existing task. Status queries never start another generation.

Two Oiy service endpoints run the pinned image/video workflows in `deploy/comfyui/workflows`.
The image model file name comes from `OIY_IMAGE_MODEL`, which the deployment workflow writes from a secret.
The ComfyUI extension must advertise durable prompt receipts and queue protection
before Engine submits work. Submission retries reuse a stable UUID, completed
history survives instance restarts, and a 30-minute deadline requests cancellation
of only that task. Workflow errors and supplier responses are not echoed to users.

A request with the header `x-anify-debug: 1`, which Codex Shell sends for debug runs, returns the
prepared Campaign 0 files in any adventure and never contacts the endpoints. Campaign 0 keeps its own order.

Generated files go to the private `oiy-ai-anify-media-preview` R2 bucket through
`ANIFY_MEDIA_ASSETS`, never the public world-assets bucket. Results contain
signed asset URLs that stay the same within a 15-minute window and are valid for 15 to 30 minutes, for
which the browser may keep the file. Read task status to refresh a link; the public `/r2/`
route cannot serve private media. Set the media secrets of [Worker secrets](#worker-secrets)
in **preview** before accepting paid generation. Missing configuration fails closed. Production media bindings are intentionally
not enabled by this preview integration.

Web emits the same skill invocation in the existing GM thread, shows pending/error
states, refreshes task status automatically and renews signed links on restored
conversation cards.

Local contract and browser tests do not prove GPU generation, cloud availability,
five-minute idle sleep or billing; those remain separate end-to-end acceptance gates.
