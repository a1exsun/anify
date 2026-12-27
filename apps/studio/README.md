# Anify Studio

Anify Studio is the creator workspace for Engine world content. It owns world drafts, bilingual content, collaborators and revision history, and submits finished worlds to this repository. Engine never reads Studio D1 directly.

## Content architecture

```mermaid
flowchart LR
  Creator["Creator in Studio"] -->|save revision| D1["D1 authoring source"]
  D1 -->|submit| PR["Pull request to worlds/ on dev"]
  PR -->|merge, check and publish| KV["Engine runtime KV"]
  KV --> Engine["Engine"]
```

- D1 holds the drafts, and `worlds/` on `dev` what players get. [docs/modules.md](docs/modules.md) describes the way from one to the other.
- Every save creates an immutable D1 revision. Saving does not change Engine runtime content.
- An account owns at most 20 worlds, and a world keeps at most 500 revisions. A full world can still be submitted.
- Submitting validates the current revision. After the merge the Worker checks it again and writes one complete bundle to `worlds:<worldId>:published`. Without a repository, [a command](../engine/README.md#rooms-and-worlds) does that.
- **Restore published** saves what players get now as the newest draft.
- An item that is stackable in the newest draft stays so in the next one. Deleting it frees its ID.
- An editor can leave a world.
- A new account with the verified email of an earlier one takes over its worlds, memberships, drafts and submitted modules with the first request. The admin role, uploaded games and the right to publish them stay with the earlier account.
- KV is the Engine runtime source.
- Only the owner can submit a world, because that puts it under [a public license](../../worlds/LICENSE). A maintainer reviews the pull request: a published world reaches every player, and its texts reach the GM. Engine discovers published worlds by paging through the `worlds:` KV prefix; Studio never writes a shared `worlds:index`.
- Submitted content is public; drafts stay visible only to the owner and editors. `available: true` lists the world for adventures and lets players enter it. `available: false` hides it from that list and blocks entry, but does not make it private or undo publication. Changes take effect on the next publication.
- Publication requires a playable entry: new saves must start in an unlocked town connected in both directions to an unlocked adventure area. Every enemy needs health above zero and no negative reward, and only the last step of a prologue ends it. The format and all its checks are in `packages/module-contract`.
- A world can be deleted in Studio, except the default one. Players keep what is published.
- Every world maintains exactly two structurally aligned locales: `zh` and `en`.
- R2 assets are shared across environments. Studio reads existing assets and stores manually supplied asset fields, which are paths of the website such as `/r2/…`; it uploads nothing to R2 but the files of [submitted rooms and worlds](docs/modules.md). [Public files](../engine/README.md#public-files) tells how they get there.

## Environments

| Runtime | D1                             | KV                       | R2                    |
| ------- | ------------------------------ | ------------------------ | --------------------- |
| Preview | `anify-studio-content-preview` | Preview Engine namespace | Shared `anify` bucket |
| Local   | `.local/<port>` of this clone  | Shared with local Engine | Local buckets         |

## Local development

Run this in the repository root. It needs no account, no key and no `.env.local`:

```bash
corepack pnpm install --frozen-lockfile --ignore-scripts
node --run dev
```

Studio is on http://localhost:5174, one port above Web. With `-- --port 6100` it is on 6101.

1. Sign in with the test account that the command prints. It is an [admin](#admin-test-save-editing), may publish games, and may edit its own save. A sign-in with Google or Apple is emulated and makes an ordinary member.
2. Edit [Lantern Bay](../../worlds/lantern-bay/world.json), the world in which new players start, or create a world and fill it in. The page names what is still missing.
3. Submit it. A stand-in for GitHub gives the address of a pull request, and `http://localhost:5173/__local/merge/<number>` merges it. Then players can enter the world.
4. Under Games, upload a ZIP and play it. It runs on `127.0.0.1`, another site than Studio, as when deployed.

The API, `ModulePublisher` and the game origin are the deployed Workers, started by [`tools/local/workers/studio.ts`](../../tools/local/workers/studio.ts) on local storage. They reach no network. After a change in `worker/`, start the command again; the page updates by itself. `-- --reset` empties the data. The avatar in the profile settings cannot be uploaded locally, because Firebase Storage is not emulated.

Firebase authenticates users. The API verifies Firebase ID tokens, records the authenticated user in D1, and enforces world owner/editor access.

## Game packages

Creators can upload small static games as ZIP files. They run on an isolated origin. See [docs/game-packages.md](docs/game-packages.md) for the package format, the Engine binding, the configuration and the known browser limits.

## Rooms and worlds

Users build rooms for the apartment and worlds for adventures with their own AI, on their phone. [docs/modules.md](docs/modules.md) describes the addresses, the drafts and how finished ones become pull requests to this repository.

### The page on the phone

`/room/<key>` and `/world/<key>` on the isolated origin of the games show a draft on the phone of its author while their AI changes it. The build
makes each from `module-page/` as a single file, `dist/room.html` and `dist/world.html`, served in a sandbox. `dist/chat.html` holds both for apps that
show them in the chat, in a sandbox of the app: `chat.ts` talks to the app and starts the right one. The code of the AI runs only in these sandboxes.
`live.ts` runs it, connects again and answers; `room.ts` and `world.ts` say what the code can use, save the draft after every run and tell the AI what
`submit` would refuse. `LIGHT` in `stage.ts` follows the light of a room in the UE scene; change both together. `fight.ts` uses the battle
rules of `apps/engine/src`. `shared/gallery.ts` lists the pictures of the website that a world may use; the build copies them from `apps/web/public`.

```bash
node --run test:e2e -- --project 'page-*'    # in WebKit and Chromium, against the real Worker
```

## Database and deployment

These commands, and every other one below, run in `apps/studio`:

```bash
node --run db:migrate:preview
node --run build
node --run worker:deploy:preview
```

The `${…}` values in `wrangler.jsonc` and `wrangler.games.preview.jsonc` are filled in by the deployment. [Self-hosting](../../docs/self-hosting.md#2-fill-in-the-settings) tells how to do the same before running a Wrangler command by hand, and lists them. Do not commit the result.

The Preview deployment serves both the Studio SPA and its API:

- Studio: `https://<STUDIO_HOST>`
- Health: `https://<STUDIO_HOST>/health`

## Backup and recovery

Everything a creator writes is in one D1 database, bound here as `CONTENT_DB` and in Engine as `PROMPT_DB`:

| Content | Every saved version                                         | What players get                |
| ------- | ----------------------------------------------------------- | ------------------------------- |
| Worlds  | `world_revisions`, one complete bilingual JSON per revision | KV `worlds:<worldId>:published` |
| Prompts | `prompt_revisions`                                          | KV `prompts:release:<hash>`     |

The published worlds are also in `worlds/` of the repository. Prompts are written to KV again from D1. Pictures and music are separate, see
[Public files](../engine/README.md#public-files).

The commands run in `apps/studio` with a Wrangler login that can reach the database and with the IDs filled in as above.
They were rehearsed on a local copy of the Preview data, with `--local` in place of `--remote`: Engine then served the same
world and the same prompts as Preview.

### Back up

Both commands only read. They save the draft of every world, and the draft and the published revision of the prompts:

```bash
node_modules/.bin/wrangler d1 execute CONTENT_DB --env preview --remote --json --command "SELECT w.id, w.owner_uid, w.display_name, r.revision, r.source_json FROM worlds w JOIN world_revisions r ON r.world_id = w.id AND r.revision = w.current_revision" > worlds.json
node_modules/.bin/wrangler d1 execute CONTENT_DB --env preview --remote --json --command "SELECT revision, source_json FROM prompt_revisions WHERE revision IN (SELECT revision FROM prompt_registry UNION SELECT published_revision FROM prompt_registry)" > prompts.json
```

Keep the files out of every public place: they hold unpublished drafts, the real `host.adult` prompt and user IDs.
`wrangler d1 export` is no replacement. It writes one statement per row, and D1 refuses a statement above 100,000 bytes,
which every full world exceeds.

### Go back to an older version

Prompts: open Administration → Prompts, choose the revision under Revision history, save it and publish.

Worlds: Studio does not show old revisions, but D1 keeps them all. List them:

```bash
node_modules/.bin/wrangler d1 execute CONTENT_DB --env preview --remote --command "SELECT revision, created_at FROM world_revisions WHERE world_id = '<world-id>' ORDER BY revision DESC LIMIT 20"
```

Put the world and the wanted revision into this file. It saves the old content as the newest draft and deletes nothing:

```sql
INSERT INTO world_revisions (world_id, revision, source_json, created_by)
SELECT w.id, w.current_revision + 1, r.source_json, w.owner_uid FROM worlds w
JOIN world_revisions r ON r.world_id = w.id AND r.revision = <old-revision> WHERE w.id = '<world-id>';
UPDATE worlds SET current_revision = current_revision + 1, updated_at = CURRENT_TIMESTAMP WHERE id = '<world-id>';
```

```bash
node_modules/.bin/wrangler d1 execute CONTENT_DB --env preview --remote --file back.sql
```

Then reload Studio, look at the draft and submit it. A lost KV value of a world comes back with the next push to `dev`. An old revision in which an item was not yet stackable is refused.

### Restore from a backup

1. If the database is new, apply the migrations here and in `apps/engine` with `node --run db:migrate:preview`, and let the
   owner of the world sign in to Studio once. An administrator also needs [the role](#admin-test-save-editing).
2. Write the backup back. Each file becomes the newest draft, and nothing that is there is deleted. Create the file again
   before a second try, and run it once only:

   ```bash
   node scripts/restore-sql.ts worlds.json <world-id> <revision> > restore.sql
   node_modules/.bin/wrangler d1 execute CONTENT_DB --env preview --remote --file restore.sql
   node scripts/restore-sql.ts prompts.json prompts <revision> > restore.sql
   node_modules/.bin/wrangler d1 execute CONTENT_DB --env preview --remote --file restore.sql
   ```

3. Submit the world, and publish the prompts in Studio as an [admin](#admin-test-save-editing). `/api/v1/worlds/<world-id>/metadata` of the website then shows the world.

### Damaged database

D1 can also return to a point in time, up to 30 days back, or 7 on the free plan. This exists only on Cloudflare, so it was
**not** rehearsed. It overwrites the whole database in place, including accounts, uploaded games and prompts, but not KV, so
publish the prompts again afterwards. Read
[Cloudflare's guide](https://developers.cloudflare.com/d1/reference/time-travel/) and make a backup first. The first command
only shows the bookmark of that time, the second restores it and prints the bookmark that undoes it:

```bash
node_modules/.bin/wrangler d1 time-travel info CONTENT_DB --env preview --timestamp <time, such as 2026-12-26T03:00:00Z>
node_modules/.bin/wrangler d1 time-travel restore CONTENT_DB --env preview --bookmark <bookmark>
```

## Verification

```bash
node --run verify      # lint, format, unused code, build and unit tests
./node_modules/.bin/playwright install chromium webkit    # once
node --run test:e2e    # browser tests
```

A build needs these variables in the environment or in
`apps/studio/.env.local`, which Git ignores. Any value will do for a check:

```dotenv
VITE_FIREBASE_API_KEY=demo
VITE_FIREBASE_APP_ID=demo
VITE_FIREBASE_AUTH_DOMAIN=demo.firebaseapp.com
VITE_FIREBASE_MESSAGING_SENDER_ID=demo
VITE_FIREBASE_PROJECT_ID=demo
VITE_FIREBASE_STORAGE_BUCKET=demo
# Address of the deployed Studio, and of Web, which shows the pictures
VITE_STUDIO_API_URL=https://studio.example.com
VITE_WEB_ORIGIN=https://web.example.com
# Exact origin of the isolated game site. Private play stays off while it is empty.
VITE_GAME_ORIGIN=
```

After a deployment the workflow runs `node --run e2e:cloud`. It fails unless the new version answers with its page, every
file in `migrations/` is applied to the Preview database, and the game origin answers.

### Multi-world integration test

`worker/multi-world.integration.test.ts` runs the real Worker and Durable Object on
temporary local D1, KV and R2 and a stand-in for GitHub, with synthetic users and no remote bindings.

## Admin test-save editing

Studio has a platform `admin` role, independent of world `owner` / `editor` membership.
Every Studio user starts as `member`. Admins use **Administration →
Test player saves** (`/player-saves`) to load and replace a designated test
account's save. The ordinary Web save page is read-only.

Studio forwards requests to [Engine's test-save API](../engine/README.md#admin-test-save-api) with the caller's Firebase
bearer. Both an admin role and an entry in `admin_test_players` are required.

Do not grant access until the actor and target test UIDs have been explicitly
confirmed. The first admin and test account list are provisioned by a trusted
operator in preview D1, never by a signup flow or a world owner:

```sql
-- Replace these placeholders with confirmed identities. The admin must have
-- signed in to Studio first. Verify exactly one user matched before granting.
SELECT uid, email, role FROM users WHERE uid = '<confirmed-admin-uid>';
UPDATE users SET role = 'admin' WHERE uid = '<confirmed-admin-uid>';
INSERT INTO admin_test_players(uid) VALUES ('<confirmed-test-player-uid>');
```

Apply reviewed SQL through `wrangler d1 execute CONTENT_DB --env preview --remote --file <reviewed-sql-file>`. To revoke access, set the user's role to `member` or
delete the specific `admin_test_players` row. There is no public role-granting
endpoint. Do not designate real player accounts as test accounts.

Stop active gameplay before editing; the editor does not cancel Shell generation.
