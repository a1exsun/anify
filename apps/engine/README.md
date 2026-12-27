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

`node --run dev` in the [root of the repository](../../README.md#运行) runs this Engine together with Web and a login.

For tests and direct API calls there is also an isolated fixture. It serves the real Worker on `http://127.0.0.1:18979` with synthetic
accounts and temporary data, and needs no login, secret or resource ID:

```sh
node --experimental-strip-types tests/helpers/local-engine.ts
```

[Isolated local fixture](docs/companion-adventures.md#isolated-local-fixture) describes its accounts and options.

### With preview data

This is for maintainers only. Log in to a Cloudflare account that can reach the preview resources. If the login covers several
accounts, also set `CLOUDFLARE_ACCOUNT_ID`.

```sh
node_modules/.bin/wrangler login
node --run dev
```

`wrangler.jsonc` holds a `${…}` placeholder for every value that differs between installations. For local development, replace
`${FIREBASE_PROJECT_ID}`, `${ENGINE_HOST}`, `${WORLD_DATA_ID}` and `${PROMPT_DB_ID}`, and do not commit them. A deployment
fills in all of them, see [Self-hosting](../../docs/self-hosting.md#settings).

The local server listens on port `18787`, with its inspector on `9231`. It runs local Engine code
against preview world metadata, assets, and player state, through a remote service binding
to the preview Engine's `UserStateBinding`. There is no local player-state fallback. Resetting the world through this local server resets
the authenticated account's preview state.

Media tasks also run in preview, through the remote `AdventureMediaBinding` service. Set
`ANIFY_MEDIA_SIGNING_KEY` in the git-ignored `.dev.vars.local` to the same secret as preview.
Links to completed media point to preview, and local development needs no API key for generation.

`node --run dev` first checks that Preview's contract version matches local code. A mismatch
stops startup: local gameplay uses the remote Preview DO, so deploy the matching Preview
Engine before restarting local development after a protocol or storage-contract change.

```sh
node --run check
node --run test
node --run deploy:preview
```

A push to `preview` deploys through the workflow instead, which then runs `node --run e2e:cloud`: does the new
version answer, with its bindings, secrets and storage? The workflow cannot apply a new Durable Object migration; that
needs `deploy:preview` by hand.

Use local `anify-codex-shell` on `28787` with the same model settings as Preview,
and Web on an available local Vite port. Firebase provides account authentication; gameplay
and character memory remain in Engine. Regenerate binding types with `node --run cf-typegen`
after changing Wrangler configuration.

For local E2E login, set `ANIFY_ENABLE_E2E_AUTH=1`, `ANIFY_E2E_AUTH_TOKEN=local-e2e-token` and
`ANIFY_E2E_AUTH_UID=e2e-user` in `.dev.vars.local`. Preview reads the token only from its Worker secret.
The check after a deployment of Engine uses the same player on Preview and deletes its save.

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
Engine DO storage. [Studio's README](../studio/README.md#admin-test-save-editing) describes how to grant them.

## Worker secrets

Set each one with `node_modules/.bin/wrangler secret put <name> --env preview`. A deployment fails while one is missing.

| Secret | Used for |
| --- | --- |
| `OIY_API_KEY` | Calls to the image and video endpoints |
| `OIY_IMAGE_ENDPOINT` | Address of the image endpoint |
| `OIY_VIDEO_ENDPOINT` | Address of the video endpoint |
| `ANIFY_MEDIA_SIGNING_KEY` | Signs links to private media. Random, at least 32 characters |
| `ANIFY_E2E_AUTH_TOKEN` | Sign-in of the cloud smoke test. Same value as the GitHub secret `E2E_AUTH_TOKEN` |

## Public files

Engine serves the bucket behind `GS_ASSETS` under `/r2/`: the background music, the prologue, the pictures
of Campaign 0 and the pictures of the published world. [public-files.json](public-files.json) lists all of them with their size,
SHA-256 and content type. The files themselves are not in this repository, and its licence does not cover
them. All rights are reserved; do not reuse any of them without permission.

```sh
node --run public-files -- check https://<WEB_HOST> # downloads every file and compares it
node --run public-files -- upload <folder>                  # lists what the bucket lacks or holds differently
node --run public-files -- upload <folder> --write          # uploads that, then reads everything back
```

`upload` needs a Wrangler login that can reach the bucket `anify`. The folder holds the files under the paths of the list.

For an installation of your own, create a bucket named `anify` in your account, put your own files under the same paths, write
their values into the list, and upload them. Your world may name other pictures: Studio takes any path under `/r2/`.

Add a file to the list when the code or a published world starts to use it. Give changed content a new path, because browsers
keep a file for a year.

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
A player can generate 1000 pictures and videos per calendar month (UTC). Beyond that, the tools refuse and say
that generation works again on the first day of next month. Prepared Campaign 0 files do not count.

Two service endpoints run the pinned image/video workflows in `deploy/comfyui/workflows`.
The image model file name comes from `OIY_IMAGE_MODEL`, which the deployment workflow writes from a secret.
The ComfyUI extension must advertise durable prompt receipts and queue protection
before Engine submits work. Submission retries reuse a stable UUID, completed
history survives instance restarts, and a 30-minute deadline requests cancellation
of only that task. Workflow errors and supplier responses are not echoed to users.

A request with the header `x-anify-debug: 1`, which Codex Shell sends for debug runs, returns the
prepared Campaign 0 files in any adventure and never contacts the endpoints. Campaign 0 keeps its own order.

Generated files go to the private R2 bucket behind
`ANIFY_MEDIA_ASSETS`, never the public world-assets bucket. Results contain
signed asset URLs that stay the same within a 15-minute window and are valid for 15 to 30 minutes, for
which the browser may keep the file. Read task status to refresh a link; the public `/r2/`
route cannot serve private media. Set the media secrets of [Worker secrets](#worker-secrets)
first; missing configuration fails closed.

Web emits the same skill invocation in the existing GM thread, shows pending/error
states, refreshes task status automatically and renews signed links on restored
conversation cards.
