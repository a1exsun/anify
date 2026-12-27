# Self-hosting

How to run your own copy of Anify. It contacts no address, account or project of the official one: every value that
differs between two installations is a setting below. The names of Workers, buckets and queues stay as they are, because they
only have to be unique inside your own Cloudflare account. That includes the bucket `oiy-ai-anify-media-preview`.

The [Codex plugins on npm](../apps/codex-shell/README.md#plugin-packages-on-npm) belong to the official game and connect to `https://anify.ai/mcp`.
Players of your copy give their AI the address `https://<WEB_HOST>/mcp` instead.

**How far this is tested.** On a developer's machine: the builds, `wrangler deploy --dry-run` for every Worker except Shell, the
order of the database migrations, and the SQL for the first world and the prompts. Not tested: a complete installation in a new
Cloudflare account. Steps marked ⚠ have only been read in the documentation or source of the tools.

## What is not in this repository

- The [public files](../apps/engine/README.md#public-files), among them the pictures of the official world. Its text is in `worlds/anthromyth`, but [you may not use it](../worlds/LICENSE). You start with the [example world](../worlds/lantern-bay/world.json) and bring your own pictures and music.
- The real text of the prompt `host.adult`, which is a placeholder here.
- The extension that makes ComfyUI accept [Engine's media tasks](../apps/engine/README.md#adventure-media-mcp-contract). Without it, generated pictures and videos fail. Everything else works.
- Unreal Engine. Building the apartment scene needs [your own engine](../apps/ue/README.md). Without it the explore page says that the scene is unavailable.

## Accounts

- **Cloudflare** with the Workers Paid plan, which Containers need, and a domain that is a zone in this account. The games run on
  `workers.dev`, and Studio refuses them unless its own address is on another domain.
- **Firebase** on the Blaze plan. [Sign-in](../apps/web/FIREBASE_AUTH_FLOW.md#用自己的-firebase-项目) and
  [Billing](../apps/billing/docs/deployment.md) describe its setup.
- **A model gateway** with an HTTPS address that offers [streaming Chat Completions](../apps/codex-shell/README.md#model-gateway), and its key.
- **GitHub**, for the later deployments, and for rooms and worlds that are submitted to your fork with [a GitHub App](../apps/studio/docs/modules.md#submitted-modules). Docker, for the first one of Shell.

## Settings

Set these as GitHub Actions variables. `FIREBASE_PROJECT_ID` belongs to the repository, because Billing uses another environment;
all others belong to the environment `preview`. Hosts have no `https://` and no path.

| Variable | Value |
| --- | --- |
| `FIREBASE_PROJECT_ID` | ID of the Firebase project |
| `WEB_HOST` | Host of Web |
| `WEB_ZONE` | The Cloudflare zone of that host, such as `example.com` |
| `ENGINE_HOST` | Host of Engine |
| `STUDIO_HOST` | Host of Studio |
| `UE_HOST` | Host of the apartment scene, in the same zone as Web. Leave it out if you have no scene |
| `WORKERS_SUBDOMAIN` | The part before `.workers.dev` in the addresses of your account |
| `HOME_WORLD_ID` | ID of the world that new players enter. `lantern-bay` is the [example world](../worlds/lantern-bay/world.json) |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_STORAGE_BUCKET` | From the settings of your Firebase web app |

And these as secrets of the environment `preview`, because Actions hides only secrets in its public logs:

| Secret | Value |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | The account, and a token that may deploy Workers |
| `STUDIO_D1_DATABASE_ID`, `PROMPT_DB_ID` | ID of the D1 database, the same in both |
| `STUDIO_KV_NAMESPACE_ID`, `WORLD_DATA_ID` | ID of the KV namespace for worlds, the same in both |
| `OAUTH_KV_ID` | ID of the KV namespace for plugin sign-in |
| `MODEL_GATEWAY_URL`, `MODEL_NAME` | Origin of the model gateway, and the model |
| `IMAGE_MODEL_NAME` | File name of the image model in ComfyUI. Any text without ComfyUI |
| `E2E_AUTH_TOKEN` | A random value of 32 characters or more. The check after an Engine deployment signs in with it |
| `VITE_SENTRY_DSN_WEB` | Optional. Where Web sends its error reports, a DSN of Sentry |
| `ACCEPTANCE_EMAIL`, `ACCEPTANCE_PASSWORD` | Optional. A test account for `acceptance.yml`, which fails without it |

Billing has [variables of its own](../apps/billing/docs/deployment.md#sign-in-of-the-workflow).

A deployment writes these values into the `${…}` places of `wrangler.jsonc` and stops with a list of the names that are missing.
A build stops in the same way.

## First deployment

The workflows only update Workers that exist, so the first deployment is by hand. Install everything in the root of the repository
as in the [README](../README.md#运行), and log in with `apps/engine/node_modules/.bin/wrangler login`. `wrangler` below is
`node_modules/.bin/wrangler` in the folder of each app.

### 1. Resources

```sh
wrangler d1 create anify-studio-content-preview
wrangler kv namespace create WORLD_DATA
wrangler kv namespace create OAUTH_KV
wrangler r2 bucket create anify                          # public files
wrangler r2 bucket create oiy-ai-anify-media-preview     # generated pictures and videos
wrangler r2 bucket create anify-game-packages-preview
wrangler r2 bucket create anify-ue-preview               # only with an apartment scene
wrangler r2 bucket create anify-codex-shell-preview-session-snapshots
wrangler r2 bucket lifecycle add anify trials trials/ --expire-days 30    # pictures of worlds that were only tried out
wrangler queues create anify-codex-shell-preview-runs
wrangler queues create anify-codex-shell-preview-runs-dlq
```

Keep every bucket private. Web is a route and not a custom domain, so also create a proxied DNS record for `WEB_HOST`, such as
`AAAA 100::`. ⚠

### 2. Fill in the settings

Write the variables and the IDs above into a file outside the repository, as `export NAME=value`. Add what the workflows derive for the builds:

```sh
export VITE_FIREBASE_PROJECT_ID=$FIREBASE_PROJECT_ID VITE_FIREBASE_AUTH_DOMAIN=$FIREBASE_PROJECT_ID.firebaseapp.com
export VITE_WEB_ORIGIN=https://$WEB_HOST VITE_STUDIO_ORIGIN=https://$STUDIO_HOST VITE_STUDIO_API_URL=https://$STUDIO_HOST
export VITE_ADVENTURE_MEDIA_ORIGIN=https://$ENGINE_HOST VITE_ENVIRONMENT=preview
export VITE_GAME_ORIGIN=https://anify-games-preview.$WORKERS_SUBDOMAIN.workers.dev VITE_GAME_ORIGINS=$VITE_GAME_ORIGIN
export MODULES_REPO=   # <owner>/<name> of your fork, which takes submitted rooms
export VITE_UE_SCENE_URL=   # with a scene: https://$UE_HOST/
```

Load it with `source`, then run this in the root. Do not commit the result; `git restore 'apps/*wrangler*.jsonc'` undoes it.

```sh
node scripts/fill-config.ts apps/{engine,studio,codex-shell,web}/wrangler.jsonc apps/studio/wrangler.games.preview.jsonc
```

### 3. Deploy in this order

A Worker can only bind Workers that exist, and Engine and Studio bind each other. Setting the first secret of a Worker creates it
empty, which is enough for Studio to bind Engine. So Engine gets its secrets before Studio is deployed. ⚠ If Cloudflare refuses
that, remove the line with `ANIFY_ENGINE` from Studio's filled configuration for this one deployment, and deploy Studio again after Engine.

1. **Billing**: its [first setup](../apps/billing/docs/deployment.md#first-setup). Nothing else waits for it, but account pages fail until it is there.
2. **Database**, Studio's tables first:

   ```sh
   (cd apps/studio && node --run db:migrate:preview)
   (cd apps/engine && node --run db:migrate:preview)
   ```

3. **Secrets of Engine**: `wrangler secret put <name> --env preview` in `apps/engine` for each of the [five](../apps/engine/README.md#worker-secrets).
   All must be set. Without ComfyUI, enter any text for its key and addresses.
4. **Studio, then the site of the games and of the drafts of rooms and worlds**, in `apps/studio`. `GAME_URL_SECRET` is one random value of 32 characters or more, the same in both:

   ```sh
   wrangler secret put GAME_URL_SECRET --env preview
   wrangler secret put GAME_URL_SECRET --config wrangler.games.preview.jsonc
   node_modules/.bin/vite build --mode preview
   wrangler deploy --env preview
   wrangler deploy --config wrangler.games.preview.jsonc
   ```

5. **Engine**: `node --run deploy:preview` in `apps/engine`.
6. **Shell**, after Engine, because it reads the prompts through a binding to Engine's entrypoint `PublishedPrompts`. With Docker running, in `apps/codex-shell`: `wrangler secret put OIY_PREVIEW_API_KEY --env preview` with the key of the
   model gateway, then `node --run deploy:preview`.
7. **Scene**, only if you have one: build and upload it as in its [README](../apps/ue/README.md#发布到-preview), run
   `node scripts/fill-config.ts apps/ue/host/wrangler.jsonc`, set `SESSION_KEY`, and run
   `wrangler deploy --config host/wrangler.jsonc --env preview` in `apps/ue`.
8. **Web**, after Shell, Engine and Studio, because it binds all three. In `apps/web`: `node_modules/.bin/vite build`, then
   `wrangler deploy --env preview --var "FIREBASE_API_KEY:$VITE_FIREBASE_API_KEY"`.

### 4. First world and prompts

New players enter the world that the variable `HOME_WORLD_ID` names, and Studio refuses to delete that world. With `lantern-bay`
that is the [example world](../worlds/lantern-bay/world.json) in this repository, a small world in Chinese and English: a town, two
places for adventures and a prologue. Change it in Studio as you like.
To start with another world, put it into `worlds/<id>/` and use its ID. To start without any, leave out the world in the steps 2 and 4: the
first world that an administrator creates in Studio gets the ID in `HOME_WORLD_ID`, and players can enter it once it is published.
Until then the website says that there is no world yet.

1. Sign in to Studio once, and [make yourself an administrator](../apps/studio/README.md#admin-test-save-editing). Its `SELECT` also shows your `uid`.
2. In `apps/studio`, import the world and the prompts of this repository as drafts. Replace `<your-uid>`:

   ```sh
   node scripts/import-world.ts ../../worlds/lantern-bay/world.json <your-uid> > import.sql
   wrangler d1 execute CONTENT_DB --env preview --remote --file import.sql

   node -e '
   const documents = require("node:fs").readFileSync("../engine/prompts/documents.json", "utf8");
   console.log(JSON.stringify([{ results: [{ revision: 1, source_json: documents }] }]))' > prompts.json
   node scripts/restore-sql.ts prompts.json prompts 1 > restore.sql
   wrangler d1 execute CONTENT_DB --env preview --remote --file restore.sql
   rm import.sql prompts.json restore.sql
   ```

3. In Studio, open Administration → Prompts, write your own `host.adult`, save and publish. Until then every prompt read fails.
4. Publish the world, in `apps/engine`. `<ID>` is that of the KV namespace for worlds:

   ```sh
   WORLD_DATA_ID=<ID> node --run publish-module -- ../../worlds/lantern-bay --write
   ```

   A world that you changed in Studio needs its new file first. The button **Publish with a command** there gives it to you.

### 5. Submitted rooms and worlds

People can build rooms and write worlds without this, but not submit them. [Set up the GitHub App](../apps/studio/docs/modules.md#submitted-modules) of your
fork. ⚠ First protect `dev` and `preview` from it as described there, because the App can write to the repository.

### 6. Other AIs

An AI on the web can use the tools only if its callback is on a list: Claude and ChatGPT are, and so is every program on the player's
own computer. To let another one in, add its whole callback address as one line to `CLOUD_CALLBACKS` in
[`apps/web/server/anify-oauth.ts`](../apps/web/server/anify-oauth.ts) and deploy Web. The address is compared letter by letter.
Add only an AI you trust, because the access of a player who allows it goes there.

## Check it

| Address | Expected |
| --- | --- |
| `https://<ENGINE_HOST>/health` | 200 |
| `https://<ENGINE_HOST>/api/v1/worlds/home/metadata` | 200 after the world is published |
| `https://<STUDIO_HOST>/health` | 200, with the names of all migrations |
| `https://anify-games-preview.<WORKERS_SUBDOMAIN>.workers.dev` | 404, with a `Content-Security-Policy` header |
| The same with `/room/` and 43 times the letter `x` | 404, with the text "This draft is gone." |
| `https://<UE_HOST>/` | 401, if you have a scene |
| `https://<WEB_HOST>/` | The login page. After you sign in, the home page answers a chat message |

## Later deployments

Set the variables and secrets in GitHub. Then push to `dev`, wait for Verify, and move `preview` to the same commit. Only the apps
with changed files are deployed, in no fixed order. If Shell's deployment fails because it needs an entrypoint of Engine that is not
there yet, run its workflow again once Engine is deployed. The workflows cannot apply a database migration, and those of the other apps than
Shell cannot apply a new Durable Object migration or change a route. Do that by hand as above, before the push.

No workflow publishes a change of `apps/engine/prompts/documents.json`. Make the same change in Studio under Administration → Prompts and
publish it there.
