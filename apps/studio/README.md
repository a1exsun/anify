# Anify Studio

Anify Studio is the creator workspace for Engine world content. It owns world drafts, bilingual content, collaborators, revision history, and publication. Engine never reads Studio D1 directly.

## Content architecture

```mermaid
flowchart LR
  Creator["Creator in Studio"] -->|save revision| D1["D1 authoring source"]
  D1 -->|publish and compile| Bundle["Complete bilingual world bundle"]
  Bundle -->|single atomic KV put| KV["Engine runtime KV"]
  KV --> Engine["Engine"]
  Studio -->|iframe messages| Web["Web Gaussian editor"]
  Web -->|save request| Studio
```

- D1 is the only authoring source of truth.
- Every save creates an immutable D1 revision. Saving does not change Engine runtime content.
- Publishing validates the current revision and writes one complete bundle to `worlds:<worldId>:published`.
- KV is the Engine runtime source. The old file seed and split-key content paths are not part of this system.
- Owners and editors can publish any world they can access. Engine discovers published worlds by paging through the `worlds:` KV prefix; Studio never writes a shared `worlds:index`.
- Published content is public; drafts stay visible only to the owner and editors. `available: true` lists the world for adventures and lets players enter it. `available: false` hides it from that list and blocks entry, but does not make it private or undo publication. Changes take effect on the next publication.
- Publication requires a playable entry: new saves must start in an unlocked town connected in both directions to an unlocked adventure area. 3D scenes are optional.
- Drafts can be deleted. The default world, published worlds, and worlds with a pending publication cannot.
- Every world maintains exactly two structurally aligned locales: `zh` and `en`.
- The Gaussian editor is implemented once in Anify Web at `/scene-editor`. Studio embeds it in an iframe and persists shared geometry into both locales.
- R2 assets are shared across environments. Studio reads existing assets and stores manually supplied asset fields; it does not upload or mutate R2.

## Environments

| Runtime                | D1                             | KV                       | R2                    |
| ---------------------- | ------------------------------ | ------------------------ | --------------------- |
| Local Studio + Preview | `anify-studio-content-preview` | Preview Engine namespace | Shared `anify` bucket |

Local development intentionally uses the remote Preview D1 and KV bindings.

## Local development

```bash
pnpm install
pnpm dev
```

Studio runs at `http://localhost:5174` in the current workspace setup. Run Anify Web at `http://localhost:5173` to use the Gaussian iframe editor locally.

Client configuration, in an untracked `.env.local`. A build stops when a Firebase value or `VITE_SCENE_EDITOR_URL` is missing:

```dotenv
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_STUDIO_API_URL=https://studio.preview.anify.ai
VITE_SCENE_EDITOR_URL=http://localhost:5173
# Exact origin of the isolated game site. Private play stays off while it is empty.
# Locally, with scripts/isolated-games.ts: http://127.0.0.1:8790
VITE_GAME_ORIGIN=
```

Local Studio frontend development uses the deployed Preview API. Do not run a local Worker against the shared Preview D1/KV bindings: a locally simulated Durable Object would be a second publication coordinator. Worker fault tests use isolated fakes; live publication checks use the deployed Preview coordinator.

Firebase authenticates users. The API verifies Firebase ID tokens, records the authenticated user in D1, and enforces world owner/editor access.

## Game packages

Creators can upload small static games as ZIP files. They run on an isolated origin. See [docs/game-packages.md](docs/game-packages.md) for the package format, the Engine binding, the configuration and the known browser limits.

## Database and deployment

```bash
pnpm db:migrate:preview
pnpm build
pnpm worker:deploy:preview
```

The `${…}` values in `wrangler.jsonc` and `wrangler.games.preview.jsonc` are filled in by `.github/workflows/deploy-studio.yml` at the repository root. Fill them in the same way before running a Wrangler command by hand, and do not commit the result.

The Preview deployment serves both the Studio SPA and its API:

- Studio: `https://studio.preview.anify.ai`
- Health: `https://studio.preview.anify.ai/health`

Publication uses one `WorldPublisher` Durable Object per world. It serializes requests, checks the requested revision again inside the coordinator, and persists a small journal before writing KV. The journal references the immutable D1 source revision. If an external write fails, the publication stays pending and an alarm retries every minute; later publications first recover that entry. A matching KV bundle avoids a repeated write, and an already committed D1 publication avoids replaying KV after a lost acknowledgement. Only the final D1 batch marks the publication published. KV propagation to readers remains eventually consistent.

## Verification

```bash
pnpm test
pnpm lint
pnpm build
node scripts/isolated-games-smoke.ts http
E2E_BASE_URL=https://studio.preview.anify.ai pnpm e2e:cloud
```

`content:verify-publication:preview` is a controlled live verification command. It requires the temporary `STUDIO_E2E_AUTH_TOKEN` Preview Worker secret and matching local environment value. The script:

1. saves a unique test marker in all supported Engine metadata dimensions plus campaigns, scene catalog, and documents for both locales;
2. publishes the revision and verifies the exact Preview KV bundle and Engine responses;
3. restores the original D1 source with optimistic concurrency control;
4. republishes and verifies that KV and Engine contain no test marker.

Delete the temporary Worker secret immediately after the verification run.

### Multi-world integration fixture

`worker/multi-world.integration.test.ts` runs the real Worker and Durable Object on
temporary local D1 and KV, with synthetic users and no remote bindings.

`tests/fixtures/published-worlds.kv.json` holds two minimal playable bilingual worlds,
exactly as publication writes them. From an Engine checkout, load them into a throwaway
local namespace (`<engine-config>` must bind `WORLD_DATA` without `remote: true`):

```bash
wrangler kv bulk put <studio>/tests/fixtures/published-worlds.kv.json --local \
  --persist-to <temp-dir> --binding WORLD_DATA --config <engine-config>
```

After changing the publication format, regenerate it with
`pnpm vitest run worker/multi-world.integration.test.ts -u`.

## Admin test-save editing

Studio has a platform `admin` role, independent of world `owner` / `editor` membership.
Migration `0005_admin_access.sql` defaults every existing and new Studio user to
`member`; it grants no permissions automatically. Admins use **Administration →
Test player saves** (`/player-saves`) to load and replace a designated test
account's save. The ordinary Web save page is read-only.

The Engine exposes `GET` / `PUT /api/v1/admin/players/:uid/save`. Studio forwards
requests through its `ANIFY_ENGINE` service binding with the caller's Firebase
bearer. Engine verifies the bearer and consults Studio's private `AdminAccess`
entrypoint through `STUDIO_ADMIN_ACCESS` on every request. Both an admin role
and an entry in `admin_test_players` are required, including on retries. Role
lookups are not cached, and unavailable authorization fails closed. Preview E2E
auth tokens cannot use the admin interface. This feature is enabled only for
preview (and local Engine development using preview Studio authorization).

Deployment order: apply Studio's D1 migrations, deploy Studio (including
`AdminAccess`), then deploy Engine with its service binding and the Web update.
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

A save read returns `{ initialized, record, version }`. Replacement requires
`{ record, expectedVersion }` plus `Idempotency-Key`. Reuse the same key and body
when retrying an uncertain request. The record UID must match the selected
account; derived projection fields are not stored. A stale version returns 409
and requires a reload. Successful replacement clears the pending Engine turn,
while keeping character memories and existing operation receipts. Stop active
gameplay before editing; the editor does not cancel Shell generation.
