# anify-codex-shell

`anify-codex-shell` is Anify's business-free, server-side Codex runtime. It uses the installed Codex App Server for native text deltas, plugins, tool execution, and resumable threads, and delegates all game state and rules to Engine MCP.

The workflows of the GM and of character chat come from the same `anify-gm` plugin used directly in Codex.
Shell supplies only the choice between them, the personas of the characters, tenant/thread/operation context, delivery, and persistence.
Its App Server adapter exposes the native deltas omitted by the TypeScript SDK's exec stream;
it does not implement another model or tool-execution loop.

## Architecture

```text
Browser POST + SSE
  -> anify-web same-origin gateway
  -> Cloudflare Service Binding
  -> anify-codex-shell Worker / one Durable Object shard per verified Firebase uid
  -> Cloudflare Queue (one run per message)
  -> typed RPC back to the owning Durable Object / Container
  -> @openai/codex app-server (native item/agentMessage/delta)
  -> the Anify plugin
  -> Engine MCP

Successful turn
  -> leave out what Codex does not read again, stream and gzip the canonical Codex rollout
  -> immutable R2 session snapshot
  -> atomic Durable Object commit of snapshot pointer, messages, events, and run completion
```

The preview Shell Worker `anify-codex-shell-preview` has `workers_dev:false`, `preview_urls:false`, and no public route. It is callable by the Web gateway through a Service Binding.

The outer Worker verifies the Firebase bearer before hashing its verified `uid` into a shard name. The Durable Object verifies the same bearer again before accessing run state. Unsigned JWT claims never select a user shard.

Each user shard stores only Shell delivery state in Durable Object SQLite:

- logical thread and Codex SDK resume id;
- run status and idempotency metadata;
- versioned public display events;
- user and final assistant messages for Web history.

There is no upgrade between schema versions: a shard with another `SCHEMA_VERSION` starts with empty tables and keeps only its
control token. The threads and messages of that user are then gone, while the save in Engine stays.

`POST /v1/runs` publishes the minimal `{ version, shard, runId }` message first and stores the queued run only
when that worked, in one step that a delivery waits for. So no stored run is without a message, and a message
without a stored run does nothing. The Queue consumer awaits the owning shard's typed RPC for the whole run; it does not
detach work with `waitUntil`. Duplicate deliveries are safe no-ops, while a `running` record with
no live controller is terminated as `RUN_INTERRUPTED` instead of being executed twice. So is a run whose
container stream ends before `turn.completed` or `turn.failed`. Exhausted primary
deliveries move to the environment's DLQ; its consumer calls the owning shard's typed terminalizer
and records `RUN_QUEUE_EXHAUSTED` unless that exact run still has a live controller. A new instance of the Durable
Object first terminates every `running` record as `RUN_INTERRUPTED`, because its message may already be acknowledged,
and every queued one whose token has expired.

Before a run is claimed, the container must answer `/internal/ready`. If it is stopping, not there yet or
silent for 30 seconds, the run stays `queued` and the Queue delivers it again after 5, 10, 20, 40 and 80 seconds;
`RUN_CONTAINER_NOT_READY` in the log says why.

Codex rollout files are runtime state, not business state. After a successful turn the canonical
rollout is validated, streamed to the environment's R2 bucket, and its pointer is committed atomically
with the final public messages/events. If it cannot be stored, the turn still completes, as Engine has
already saved it: the thread keeps its previous snapshot, in which the model does not know this turn,
and the Worker logs `SESSION_SNAPSHOT_NOT_STORED`. A resumed Codex
thread is restored from that exact snapshot before `resumeThread`; a missing or invalid snapshot
fails closed. Engine remains the authority for game saves and character memory.

A snapshot starts at the last user turn before the latest compaction and has no `mcp_tool_call_end` records,
so it does not grow with the length of an adventure (`src/server/tidyRollout.ts`). Check this against
`rollout_reconstruction.rs` of Codex when `@openai/codex` is updated.

Raw Codex SDK events stay inside the Shell. Reasoning, tool calls, MCP arguments/results, filesystem activity, and Codex SDK thread ids are never exposed to the browser.

## Local development

`node --run dev` in the repository root starts the Shell with everything else, without an account or Docker.
`tools/local/workers/shell.ts` runs `src/index.ts` as it is and replaces only the container library: the server of the
container runs as a process of this machine, with its own Codex home. There is no model, so only debug runs and those with the [own model of the player](#the-model-of-the-player) work, and any
other message is answered with a hint to turn on debug mode. `tests/server/localShell.test.ts` covers it.

The Worker with its real container is needed only for real replies and for changes of the image. This needs a running Docker engine, because `wrangler dev` builds the container image from
`Dockerfile`. The checks and tests do not need Docker.

`wrangler.jsonc` holds a `${…}` placeholder for every value that differs between installations. Set `FIREBASE_PROJECT_ID`,
`WEB_ORIGIN` (the address of Web) and `ANIFY_ENGINE_MCP_URL` (the HTTPS address of Engine with `/mcp`) in the gitignored `.env`.
For debug runs no model setting is needed; see [Debug mode](#debug-mode). For real replies, set `OIY_PREVIEW_API_KEY`, `ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL` and `ANIFY_CODEX_SHELL_MODEL` there
too. Then:

```bash
corepack pnpm install --frozen-lockfile --ignore-scripts
node --run test
node --run dev
```

Once it is ready, `http://127.0.0.1:28787/health` returns `{"ok":true}`.

`wrangler dev` uses the preview settings in `wrangler.jsonc`: the configured model with high reasoning and a
270-second turn limit. `ANIFY_CODEX_SHELL_REASONING` and `ANIFY_CODEX_SHELL_RUN_TIMEOUT_MS` override them.
The Queue execution envelope adds 30 seconds. Containers sleep after four idle minutes; in-flight
container requests keep them awake, and the idle timer restarts after the last request completes. Timeout
overrides are capped at 840 seconds to stay below the Queue consumer's 15-minute limit.

The prompts still come from the deployed Preview Engine through the remote binding `ENGINE_PROMPTS`, so `node --run dev` needs a Wrangler login.

Other checks:

```bash
node --run check
node --run build
node_modules/.bin/wrangler deploy --env preview --dry-run    # needs Docker
```

Pushing changes of the Shell or its image to the `preview` branch checks that Verify has passed for
this commit on `dev`, then deploys only `anify-codex-shell-preview`.

An active player keeps the previous Worker code for up to an hour. When a release must reach everyone at once, for example
because it changes the requests between Worker and container, run
`node_modules/.bin/wrangler versions deploy --env preview --durable-objects-code-update-mode immediate` after the workflow
and pick the new version; this cuts off the turns in progress.

A new image follows its own path: Cloudflare sends SIGTERM to each old container and stops it by force after
[15 minutes](https://developers.cloudflare.com/containers/configuration/rollouts/), which outlasts any turn. The container
finishes the turn in progress, up to the export of its snapshot, refuses new ones with 503 and then exits;
a run that it refuses waits in the Queue for the next container.
Codex ignores SIGTERM, so the turn also survives a signal to every process of the container.
`rollout_active_grace_period` is not needed: it counts from the start of a container and does not know about turns.

## Debug mode

A run with `debug: true` uses fixed replies instead of the model. Web, Shell, Codex, the Engine tools and the save work as
usual, so a test covers the whole path without spending tokens. The replies come from `src/server/debugScript.ts`
through the same loopback adapter as real ones, and send nothing to the gateway. Engine gets the header
`x-anify-debug: 1` with every tool call and answers media requests with prepared files.

- Every reply starts with `调试回复：` or `Debug reply:`, in the language of the save, or of the message in home chat.
- Home chat remembers a fact from a message that starts with `记住` or `remember`.
- The prologue always plays the step Engine asks for, whatever the player says.
- Pictures and videos come from the buttons of the page and from the immersive mode.

In an ordinary adventure one of the three choices is always a battle, and the others lead in turn to the features below. A message that is exactly one of these
phrases starts the feature directly:

| 中文 | English | Result |
| --- | --- | --- |
| 给我道具 | Give me an item | One item |
| 给我金币 | Give me gold | Gold |
| 给我任务 | Give me a quest | A quest to accept, completed when the adventure ends |
| 读战役 | Read the campaign | The GM reads the campaign open to the player and shows its whole text. Only typed, never a choice |
| 战斗 | Battle | A battle |
| 结束冒险 | End the adventure | The regular end |
| 模拟失败 | Simulate a failure | The run fails like a failed model call, and the save stays as it is |
| 模拟慢回复 | Simulate a slow reply | The reply starts after about 20 seconds |

The last two also work in the prologue and in home chat. Without the gateway address the Shell still starts, and any run that needs the gateway is
refused with `503 SHELL_CONFIGURATION_ERROR`. A conversation started that way cannot continue once a real
model is configured, because Codex resumes a conversation only with the model name that wrote it.

`tests/server/debugMode.test.ts` plays the prologue and an ordinary adventure with the real Codex against the local Engine
fixture. It is skipped while the packages of `apps/engine` are not installed.

## Cloud resource prerequisites

Create these once before the first deployment. The names must match `wrangler.jsonc`:

```bash
node_modules/.bin/wrangler queues create anify-codex-shell-preview-runs
node_modules/.bin/wrangler queues create anify-codex-shell-preview-runs-dlq
node_modules/.bin/wrangler r2 bucket create anify-codex-shell-preview-session-snapshots
```

### Model gateway

The gateway offers Chat Completions but not the Responses API that Codex requires, so the Container
starts an adapter on a random loopback port with a token created for that process. It serves only `POST /responses` and calls only
the configured model at the configured gateway. It never retries,
follows redirects, or falls back to another provider, and Codex's own retries are off for it.

The gateway origin `ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL` and the model name `ANIFY_CODEX_SHELL_MODEL`
have no default. `wrangler.jsonc` holds placeholders, which the workflow replaces from the secrets
`MODEL_GATEWAY_URL` and `MODEL_NAME`; set both in `.env` for local development. The egress allowlist is
derived from the origin. A malformed value stops the Worker and the Container; without one, only runs with `debug` or `ownModel` are accepted.

The gateway key is a separate Worker secret:

```bash
node_modules/.bin/wrangler secret put OIY_PREVIEW_API_KEY --env preview
```

Only the Preview Worker holds the key. The Container can reach only the Engine, the configured gateway and `phone.model`, which exists nowhere else; see [The model of the player](#the-model-of-the-player).
The Worker accepts only streaming POSTs for the configured model, replaces caller headers and rejects
redirects. Before a resume the server verifies the snapshot path, length, digest, thread, provider and
model. Missing or foreign history fails closed, as does removing the gateway setting.

The workflow and the Docker build install with `--ignore-scripts`. The image is built from the
repository root, because the only lock file is there.

### First deployment

A new account needs all Workers in a fixed order, see [Self-hosting](../../docs/self-hosting.md#3-deploy-in-this-order). Later pushes to
`preview` deploy the changed apps at the same time, in no fixed order.

### Capacity

Preview is limited to 10 basic Containers (0.25 vCPU, 1 GiB memory). Each user has one active run at a time and
each Queue batch contains one message. Web sends one authenticated `/api/codex/ready` warmup request on page load once
login resolves, without starting an AI run; a container silent for 30 seconds gets it a 503. Active Containers and Queue operations are the main cost
drivers. Confirm that the Containers and Queues quotas of the Cloudflare account admit these ceilings before
deploying; lower `max_instances` and the Queue's `max_concurrency` together if they do not.

Primary delivery retries five times before entering the DLQ. The DLQ terminalizer retries up to the
platform maximum of 100 times at 60-second intervals. Alert on any DLQ backlog: an owning Durable
Object outage lasting through that window requires an operator to inspect and terminalize the run;
Cloudflare deletes a message when its final configured retry is exhausted.

Do not attach an age-based R2 lifecycle expiration rule to `session-snapshots/`: a valid thread may
remain idle longer than any fixed retention window. Successful pointer replacement deletes the
previous object best-effort. A separate orphan collector may periodically enumerate committed
snapshot pointers for known user shards, then delete only unreferenced R2 objects older than a
conservative grace period. If the pointer inventory is incomplete, deletion must stop.

## Authentication

All `/v1/*` routes and `/ready` require:

```http
Authorization: Bearer <Firebase ID token>
```

Missing or invalid authentication returns `401` with the Anify login action and never starts Codex. A user whose email is not verified gets `403` with `EMAIL_NOT_VERIFIED`. The verified request token is passed to Engine MCP as a header in the settings of the run, not in an environment variable or a file; local Codex OAuth state is stripped from the container environment.

The bearer is retained only in the owning Durable Object while a queued/running turn needs it and
is cleared on every terminal state. It never enters Queue or R2. Each Engine MCP call also receives
`x-anify-operation-id` from the Shell `runId`, allowing Engine to deduplicate mutating workflow
stages across retries. The verified JWT expiry is stored beside the queued bearer and claim requires
it to cover the execution envelope (300 seconds, or 630 with the model of the player) plus 30 seconds; otherwise the run fails as
`RUN_AUTH_EXPIRED` before Codex starts.

Codex runs as the unprivileged container user with `approvalPolicy:never`.
The workflow of the GM or of a character chat and the personas are the instructions of the thread (`baseInstructions`). Codex takes the
current ones with every start and resume and sends them once with every question, also after it has shortened the history. Only a
media request such as `$anify-adventure-image` has neither and adds a skill to the turn instead: it is resolved through native `skills/list` and attached as a `skill` item
in `turn/start`. A missing or disabled one is
rejected; see the [native app-server skill contract](https://learn.chatgpt.com/docs/app-server#start-a-turn-invoke-a-skill).
The model has the tools of Engine and a few harmless ones of Codex, such as updating its plan. It cannot run commands,
read or write files, view images, edit code, search the Web or start agents: every turn runs without an
environment (`environments: []`), and `CODEX_RUNTIME_FEATURES` switches off the rest. The model reads any other document by its ID with `anify_prompt_get`.
`tests/server/codexSecurity.test.ts` compares the whole tool list that the real Codex sends, so an update of `@openai/codex`
that adds a tool fails there. The installed local plugin remains enabled. Container egress is default-deny and HTTPS inspection permits only the configured
model-provider and Engine hosts. Every internal HTTP route requires a per-shard control token that is generated once and persisted in
Durable Object SQLite.
In a character chat, `mcp_servers.anify.enabled_tools` leaves the model four Engine tools: read a prompt, begin an operation, search
memories and store one. Codex refuses every other call before it reaches Engine, whatever the persona asks for.

## Characters and threads

A request says who speaks: `gm` is true for a turn of the GM, and `characters` names the characters by ID, with or without the GM.
Characters are data, so no list of them exists here. An ID has the form of a module ID: 2 to 40 lowercase letters, numbers and
dashes. A character that somebody tries out in Studio has the ID `draft-<32 characters>-<version>`. Nobody has reviewed it yet, so it
speaks only alone, without the GM and other characters (`400`), and `nsfwEnabled` counts as `false`. For a chat, the Worker asks
Engine through `ENGINE_PROMPTS` whether each one exists, before it creates the run. The container reads their personas the same way,
one by one. The GM goes on without the voice of a character whom Engine does not know. Only Engine knows where a persona comes from, and puts the name and age of the character in front of it.

The order of the IDs does not matter. At most 8 characters fit in one turn, because every persona is part of it.

- A run without the GM uses the fixed thread `character:<id>`, or `character:<id>+<id>` for a group, and cannot request `mode:new` or a different id.
  An adventure with a character has a conversation of its own, whose id also ends with the ID of the world: `character:<id>:<world>`.
- Shell names the characters of every run to Engine in the `x-anify-characters` header, and Engine opens only their memories. The model cannot change the header.
  In a group one model speaks for all of them, so it reaches the memories of each.
- A GM run without `thread` uses `gm:default`, or `gm:<id>:<id>:default` with characters.
- `{ "thread": { "mode": "new" } }` creates `gm:<uuid>`.
- `{ "thread": { "id": "gm:<id>" } }` resumes an existing GM logical thread. The characters may differ from those of the turn before; those of this request count.
- Only one run may be active on a logical thread. Another one gets `409 THREAD_RUN_ACTIVE`.
- Only one run may be active per user. A run on another thread meanwhile gets `429 RUN_CAPACITY_REACHED`.
- Concurrent `mode:new` openings with the same user and characters return the first active run instead of allocating duplicate adventure threads.
- Shell sends the resolved GM logical thread id to Engine in the `x-anify-gm-thread-id` header. The run instruction also names it, so the model may repeat it as `gm_thread_id` of `anify_start_adventure`; Engine accepts the call without it, binds the id when an adventure starts or an unbound one resumes, and refuses another id.

## Plugin packages on npm

The plugins in `plugins/` are the only source of both this image and the npm packages that players install
directly in Codex: `@oiy-ai/anify-installer` and `@oiy-ai/anify-gm`. `anify-gm` holds both the adventures and the chat with characters, who are
data of Engine and need no plugin. The image leaves out `anify-installer`, which guides a player through the first remote save.

```bash
codex plugin marketplace add a1exsun/anify
codex plugin add anify-installer@anify-codex
codex plugin add anify-gm@anify-codex
codex mcp login anify
```

The last command opens the browser to sign in with an Anify account. Without it Codex starts, but has no Anify tools.
Then start `codex` and send `$anify-installer:anify-installer set up my save`, and after that
`$anify-gm:anify-gm-adventure start an adventure` or
`$anify-gm:anify-character-chat` with the name of a character. Codex asks before an Anify tool changes the save or creates a picture or
video; "Always allow" remembers the answer for that tool. `codex exec` cannot ask and cancels these calls.

To update, run `codex plugin add` again for each plugin. To uninstall, sign out first, because Codex keeps the
sign-in when the plugins are gone. Then remove every plugin, and the marketplace last:

```bash
codex mcp logout anify
codex plugin remove anify-installer@anify-codex
codex plugin remove anify-gm@anify-codex
codex plugin marketplace remove anify-codex
```

The marketplace at the repository root follows the npm tag `latest`. The one in `plugins/marketplaces/preview`
follows `preview`, is named `anify-codex-preview`, and is added by its path in a local clone. Install the plugins of
only one marketplace at a time: all of them name their server `anify`, so Codex would connect both to the same address.

`node --run build:plugins -- preview` or `-- production` writes the packages to `dist/plugins`, with the MCP address
and the npm tag of that target. `preview` needs `WORKERS_SUBDOMAIN`, the workers.dev subdomain of the account. Running the Publish Codex plugins workflow on the `preview` branch publishes them
through npm trusted publishing, so no npm token is stored. `plugins/PACKAGE-README.md` is the text of their npm pages.

## HTTP API

### Create a run

```http
POST /v1/runs
Authorization: Bearer <Firebase ID token>
Idempotency-Key: <1-128 letters, numbers, dot, underscore, colon, or dash>
Content-Type: application/json
```

```json
{
  "input": "继续冒险",
  "gm": true,
  "characters": ["lynn", "lyra"],
  "nsfwEnabled": false,
  "debug": false,
  "ownModel": false,
  "thread": { "mode": "new" }
}
```

`gm` and `characters` are required, see [Characters and threads](#characters-and-threads). `characters` may be empty for the GM alone.
A malformed or repeated ID, or nobody to speak, gets `400`. A character that does not exist gets `404 CHARACTER_NOT_FOUND` in a chat without the GM, and no
run is created.

`nsfwEnabled` is an optional boolean (default `false`), persisted with the queued run.
When enabled, Shell adds an explicit R18 (adults-only) narrative instruction to every turn that has characters who are all open for
R18. Their authors decide that, and Engine says it in the `X-Anify-Adult` header of each persona. One character who is closed, or whom
Engine does not know, is enough to leave the instruction out, in a chat, in a group and in a turn of the GM. The GM alone never gets it, because
nobody answers for the characters of the world. `host.adult-who` follows it and names the only ones who may take part: these characters and the player. When such a turn resumes a thread, the model also does not get the instruction of the earlier turns
(`startWithoutPrivate`), because the characters of a GM thread can change. What was told in those turns stays in the history. The instruction never goes to the
model of the player. Web requires a world reset, including deletion of all Shell threads, before changing this preference. The
instruction is not added to visible user messages.

`debug` is an optional boolean (default `false`) that replaces the model with fixed replies; see [Debug mode](#debug-mode).

`ownModel` is an optional boolean (default `false`) for [the model of the player](#the-model-of-the-player). Together with `debug` it gets `400`.

Accepted response:

```http
202 Accepted
```

```json
{
  "runId": "<uuid>",
  "status": "queued",
  "gm": true,
  "characters": ["lynn", "lyra"],
  "thread": {
    "id": "gm:<uuid>",
    "kind": "gm"
  }
}
```

Repeating the same request with the same `Idempotency-Key` returns the original run with `202`. Reusing the key for different input returns:

```json
{
  "error": "Idempotency-Key was already used for a different request.",
  "code": "IDEMPOTENCY_KEY_REUSED",
  "runId": "<existing-run-id>"
}
```

If Queue publication fails, Shell returns `503 RUN_ENQUEUE_FAILED` and has accepted nothing: there is no run, no message
in the history and no new thread. The request may be sent again, also with the same `Idempotency-Key`. Duplicate messages
remain safe because the owning shard claims once; delivery exhaustion is terminalized by the environment's DLQ consumer.

If a different request targets a thread with an active run, the Shell returns `409`; the caller subscribes to the returned run instead of cancelling it:

```json
{
  "error": "A run is already active for this thread.",
  "code": "THREAD_RUN_ACTIVE",
  "runId": "<active-run-id>",
  "status": "running",
  "gm": false,
  "characters": ["lynn"],
  "thread": {
    "id": "character:lynn",
    "kind": "character"
  }
}
```

`POST /v1/runs` accepts at most 32 KiB of input and 64 KiB of JSON and rejects anything larger with `413`,
independent of `Content-Length`. One active run permits at most eight SSE subscribers and answers a ninth with `429 SSE_SUBSCRIBER_LIMIT`; a subscriber
is disconnected if more than 256 KiB of new events are pending; the replay does not count. Web then reads `GET /v1/runs/:runId` and, when
needed, reconnects with `Last-Event-ID`. Assistant-message and NDJSON-line limits bound runtime
memory. Text deltas are persisted and published as they arrive; a message outside the output bounds
fails as `RUN_OUTPUT_LIMIT`.

### Run status and cancellation

```text
GET  /v1/runs/:runId
POST /v1/runs/:runId/cancel
```

Public run records contain the logical thread, `gm`, `characters`, status, timestamps, final response, and public error. They never contain Firebase uid, token usage, or the Codex SDK thread id.

Browser disconnection does not cancel a run. Only the explicit cancel route aborts the Codex SDK turn.

### Message history

```text
GET /v1/messages?threadId=<logical-thread-id>&limit=50&cursor=<cursor>
```

`limit` defaults to `50`. Anything but an integer from 1 to 100 gets `400`. Each page is chronological; `nextCursor` requests the next older page.

```json
{
  "messages": [
    {
      "id": "user:<run-id>",
      "runId": "<run-id>",
      "threadId": "character:lynn",
      "role": "user",
      "content": "你好",
      "createdAt": "2026-07-10T00:00:00.000Z"
    }
  ],
  "nextCursor": null
}
```

### Delete user data

```text
DELETE /v1/user-data
```

Cancels the user's runs, deletes their threads, messages and snapshots, and returns `204`. A new run meanwhile gets
`409 USER_DATA_PURGE_IN_PROGRESS`.

### The model of the player

A run with `ownModel: true` does not use the gateway. Its page asks the provider that the player has connected, so the key, the
address and the name of that model never reach the server. The player's provider reads the whole conversation, so the R18
instruction is left out, also where earlier turns of the thread had it (`src/server/ownModel.ts`). This keeps back only its
own words: what the usual model has said about it, in a reply or in the summary of a shortened conversation, stays in the history.

```text
GET  /v1/runs/:runId/model/:callId
POST /v1/runs/:runId/model/:callId
```

1. Codex asks as usual, through an adapter of this run. It calls `http://phone.model/<runId>`, and the Worker hands the
   question to the Durable Object of the same container.
2. Every page on the event stream gets `model.asked` with `{ version: 1, runId, callId }`. It has no `id` and is not stored. A page that
   connects before the answer gets it at once.
3. `GET` returns `{ messages, tools }` in the form of Chat Completions, as often as asked until the answer.
4. `POST` takes the complete reply, at most 1 MiB: `{ text, calls: [{ name, arguments }], finish }` with `finish` as `stop`, `length` or
   `tool-calls`, or `{ failed: true }`, which fails the run as `RUN_PROVIDER_UNAVAILABLE`. The first answer gets `204`. Any other form, or more than 32 calls, gets
   `400` and leaves the question open.
5. Shell names the calls `<callId>_<index>`, counted from 0. It replaces other characters than letters, digits, `_` and `-` in the name of a tool, cuts
   it to 64, and takes arguments that are not a JSON object as `{}`, because a badly written call would stay in the conversation and make the next provider refuse it.
   Codex or Engine tells the model what was wrong.

A question that is answered or gone gets `409 MODEL_CALL_ANSWERED`, and the run of somebody else `404`. A run has ten minutes instead of the usual limit. It fails earlier as `RUN_PHONE_AWAY` when a question waits for
four minutes without any page on the event stream, or for 60 seconds with a page there that does not `GET` it. A page that connects gets
the question again, and the 60 seconds start anew unless a page that stayed has read it.
Codex shortens the conversation at about 80000 tokens instead of 244800, because it does not know how much the model of the player can read. It counts one
token for three bytes, as the page does not report the real number.
Another model never steps in.
The same thread can change between this model and the usual one with every run.

## Public SSE protocol

```http
GET /v1/runs/:runId/events
Authorization: Bearer <Firebase ID token>
Accept: text/event-stream
Last-Event-ID: <optional sequence>
```

Every event except `model.asked` is persisted before delivery. Its monotonic `id` supports replay after `Last-Event-ID`; duplicate ids can be discarded by the browser. Active streams receive `: heartbeat` every 15 seconds.

The version 1 event names are the complete public allow-list:

```text
run.started
run.progress
message.commentary
message.delta
message.completed
run.completed
run.failed
run.cancelled
model.asked
```

Examples:

```text
id: 2
event: message.completed
data: {"version":1,"runId":"run-1","messageId":"item-1","text":"她抬起头。"}

id: 3
event: run.completed
data: {"version":1,"runId":"run-1","status":"completed","completedAt":"2026-07-10T00:00:01.000Z"}
```

`run.progress` carries `{ version: 1, runId, progress: { phase, state, tool? } }` from native
turn/item lifecycle events. Phases are `thinking`, `tool`, `searching`, `responding`,
and `finishing`; states are `in_progress`, `completed`, and `failed`. Only Anify tool identifiers
may be included. Arguments, results, reasoning, and assistant text are never included in progress events.
Progress uses the same persisted SSE replay as text, without becoming conversation history.

Completed native assistant messages with `phase: "commentary"` are sent as `message.commentary`
with `{ version: 1, runId, messageId, text }` while the turn is still running. They retain the same
persisted SSE replay guarantees, but never replace the final response or enter the final transcript.
Shell does not interpret game markers in them.

Native final-answer text deltas
are projected as `message.delta` with `{ version: 1, runId, messageId, delta }` immediately, so Web can
display the first character before generation finishes. Concatenate deltas for the same message id.
The public protocol emits one authoritative `message.completed` after a successful turn, together
with the snapshot commit. This final text replaces the incremental preview; failed turns never commit preview text to
conversation history.

## Image license

The images under `plugins/` are not covered by the code license. All rights are reserved by the copyright
holders named in the repository `LICENSE`, see [`plugins/ASSETS-LICENSE.md`](plugins/ASSETS-LICENSE.md).
