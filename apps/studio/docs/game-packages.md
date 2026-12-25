# Game packages

A creator uploads a static game as a ZIP, plays it privately in Studio, and, with a publisher grant, opens it to players. Studio never runs uploaded code. Games run only in the browser, on their own site.

```mermaid
flowchart LR
  Creator["Creator in Studio"] -->|upload, play, publish| Studio["Studio Worker"]
  Player["Player in Web"] --> Engine
  Engine -->|GAME_STUDIO binding| Studio
  Studio -->|files| R2["GAME_PACKAGES bucket"]
  Browser["Sandboxed iframe"] -->|ticket URL| Origin["Game origin Worker"]
  Origin -->|GAME_TICKETS binding| Studio
  Origin --> R2
```

## Package format, version 1

The manifest contract is [`shared/game-package-manifest.v1.schema.json`](../shared/game-package-manifest.v1.schema.json). [`tests/fixtures/minimal-game`](../tests/fixtures/minimal-game) is the smallest legal package:

```bash
cd tests/fixtures/minimal-game && zip -qr /tmp/minimal-game.zip .
```

- `manifest.json` and `index.html` sit at the ZIP root. `version` has three numbers without leading zeros.
- Exactly one classic JavaScript file, loaded by one `<script src>`. CSS, PNG, WebP and JPEG are allowed. Nothing else is.
- No inline script or style, `crossorigin`, modules, `eval`, network access or browser storage.
- Limits: 10 MiB compressed, 32 MiB extracted, 8 MiB per file, 256 files. `index.html` may be 256 KiB.
- Load every file at the start. A file that is first requested after the ticket ends will fail.

The ZIP reader refuses path traversal, links, duplicates, case collisions, encryption, ZIP64, archive comments, hidden or overlapping data, and any mismatch between local and central metadata. It inflates in bounded chunks, counts the real output, and stops at the first byte past the declared size.

The script scan is early feedback for creators. It can be bypassed by obfuscation and is not an isolation guarantee. The sandbox and the response policy are what isolate a game.

### Protocol

The game creates a `MessageChannel`, listens on `port1`, and sends `parent.postMessage({ type: 'anify.game.ready', v: 1 }, '*', [port2])` once. The host answers on the port with `{ type: 'anify.game.start', v: 1 }`. The game leaves with `port1.postMessage({ type: 'anify.game.exit', v: 1 })`. The host always has its own exit button.

## Who can do what

| Action | Who |
| --- | --- |
| Upload | A signed-in owner or editor of at least one world |
| List, play privately, withdraw | The author of the game only |
| Publish | The author, with an active row in `game_publisher_grants` |
| Play a published game | Players that Engine has authorized |

There is no review step: **a grant means that the author is trusted to run code in front of every player.** Give it only to trusted authors. World editors do not have it.

Grants are empty by default and have no API. An operator changes them in D1:

```sql
INSERT INTO game_publisher_grants (uid) VALUES ('<uid>');
UPDATE game_publisher_grants SET revoked_at = CURRENT_TIMESTAMP
  WHERE uid = '<uid>' AND revoked_at IS NULL;
```

Every release is tied to the grant it was published with. A revoked grant closes its releases at once, without another write. A later grant has a new id, so the author must publish again. The table refuses deletes and edits, so an id is never reused.

## Release boundary

The first release is for trusted authors only.

- **A launch URL can be copied.** Whoever holds it can read that package's files with any HTTP client until the ticket ends. The frame rules limit where a browser shows the game, not who downloads it. Put no secret in a package.
- **A game can reach third parties.** The sandbox blocks ordinary web requests, not WebRTC. This also applies to a private preview on the author's own machine, so authors should only play packages they trust. The Games page says so, and warns that the preview address can be copied. Studio never displays that address, in messages or elsewhere; it exists only in the iframe.
- **"Private" means that only the author can obtain a preview ticket.** It does not mean that a ticket the author passes on stops working.
- **Each published version needs a declaration from its trusted author**: the third-party code and assets it contains, with versions and licences, and a statement of any outbound communication. The expected statement is "none". Studio neither asks for nor stores this yet, so keep it outside Studio for now.

Required before ordinary authors may publish, and **not implemented**:

- Review of every version before it opens to players. Today a grant covers all later versions of that author.
- A platform block that closes one game or version against its author's will and keeps it closed. Today an operator can only revoke the author's grant, which closes all of their games.
- A way for players to report a game, and someone to handle the reports.
- A recorded dependency and outbound declaration for each version.
- A defence against WebRTC, or an explicit decision to accept it.

Also not implemented: upload quotas per author, deletion of old versions, and removal of unreachable files left behind when a Worker stops in the middle of an upload.

## Author API

Requests need `Authorization: Bearer <Firebase ID token>`. Cookies are never read. A request with an `Origin` outside `CORS_ORIGIN` is refused.

| Request | Answer |
| --- | --- |
| `POST /api/game-packages`, multipart `file` | `201 {pointId, kind, title}`, or `200` for a repeated identical upload |
| `GET /api/game-points` | `{points: [{pointId, kind, title, version, published, revision}], canPublish}` |
| `POST /api/game-points/launch` `{pointId}` | `{entryUrl}` for a private preview |
| `POST /api/game-points/publish` `{pointId, revision}` | `204`, `403` without a grant, `409` if `revision` is out of date |
| `POST /api/game-points/unpublish` `{pointId}` | `204`; closes the game whichever version is open |

`pointId` is `game:<uploadId>` and names one immutable version. Versions only go up within one author's game. Two authors may use the same game id without affecting each other. One version per game is open at a time.

## Engine binding

```jsonc
{ "binding": "GAME_STUDIO", "service": "<studio worker>", "entrypoint": "GamePlayerEntrypoint" }
```

- `listPublished()` returns `{pointId, kind, title, sha256}[]`.
- `launchPublished({pointId, sha256, launchId})` returns `{entryUrl}`, or `null` if that exact version is not open. `launchId` is a new lowercase UUID v4.
- Both throw when games are not configured or storage fails. `sha256` is the hash of the package content, not of the ZIP file.

## Launch URLs

```
<GAME_ORIGIN>/<player|author>/<uploadId>.<launchId>.<epoch>.<expiry>.<signature>/<sha256>/index.html
```

A ticket reads one version and names no user. It ends after one hour, or as soon as the game is published again, replaced or withdrawn. Revoking the grant ends player tickets only. Publishing again never revives an old ticket. Player tickets can be framed only by Web, author tickets only by Studio. The origin checks the ticket with Studio on every file request, and nothing is cacheable.

A page that has already loaded keeps running in the player's browser until it is closed. The origin cannot stop it.

## Configuration

Nothing is configured in the deployed environments. Until it is, the author API answers 503 and the Engine binding throws.

| Worker | Needs |
| --- | --- |
| Studio page, at build time | `VITE_GAME_ORIGIN`, the same value as `GAME_ORIGIN` |
| Studio | Migration `0006`, R2 binding `GAME_PACKAGES`, `GAME_ORIGIN`, secret `GAME_URL_SECRET` (32 characters or more) |
| Game origin, `worker/game-packages/origin.ts` | `nodejs_compat`, the same three values, service binding `GAME_TICKETS` to `GameTicketEntrypoint`, `GAME_PLAYER_ANCESTORS`, `GAME_AUTHOR_ANCESTORS` |

- The game origin must be on another registrable domain than Studio and Web. A subdomain of `anify.ai` shares cookies and is refused.
- Keep observability and request logs off for the game origin: its URLs are tickets.
- The bucket must be private, with no public domain.

### Preview rollout

The Preview CI token cannot query D1. Apply migration 0006 with the authorized
operator account before running the deployment workflow, which deploys both Workers.
Before migrating, record the current Worker versions and D1 recovery point, check that
only 0006 is pending on anify-studio-content-preview, and provision the private
anify-game-packages-preview bucket with public access disabled. Confirm the
account's workers.dev subdomain matches `VITE_GAME_ORIGIN`. Keep request logging, log drains
and live tails off for anify-games-preview.

1. Run the build:preview package script. The Preview values come from the deployment workflow.
   The scene editor must be served by https://preview.anify.ai because the
   fallback editor on workers.dev fails the separate-site check with this game host.
2. Run db:migrate:preview and verify that no migrations remain pending.
   Run the Deploy Studio workflow on the preview branch, or deploy manually with worker:deploy:preview then games:deploy:preview.
   Studio must expose GameTicketEntrypoint before the game Worker binds it.
   No publisher grants are created by the migration.
3. On first activation Home sets the same random GAME_URL_SECRET of at least
   32 characters on anify-games-preview first and anify-studio-preview second.
   Without it the game host returns 404 and author operations return 503.
4. Bind Engine GAME_STUDIO to anify-studio-preview / GamePlayerEntrypoint.
   Check the Web frame policy, the Studio editor and both frame audiences
   before granting any publisher access. Only https://preview.anify.ai may
   frame player games and only https://studio.preview.anify.ai may frame author games.

For rollback, disable the game host first to stop existing tickets. Remove
the Engine game binding and the game Worker's dependency on Studio before
restoring a Studio version without the new entrypoints. Restore the previous
Studio assets with that version. Keep the additive 0006 tables, private objects
and grant history. Worker rollback does not undo published world KV or D1
changes. Review any intervening publications separately.

### Studio page

`VITE_GAME_ORIGIN` is the only source of the site that Studio may open games from. The build writes a `frame-src` policy into `index.html`, ahead of everything else, and into `_headers` for hosts that read that file. The policy allows Firebase sign-in, the reCAPTCHA check for phone sign-in, the scene editor, and the game site. Uploaded packages and launch responses cannot add to it.

- While the value is empty, no game site is allowed, "Play" is disabled and no ticket is requested.
- A wildcard, a path, plain HTTP, or a host on the site of Studio, Web or sign-in stops the build.
- If the launch response points anywhere but an author ticket on that site, Studio refuses it without showing the address.

The policy covers the whole Studio page. A game can therefore still move its own frame to one of the other listed sites, but not to a site of its choice.

### Web

- The game page may be cross-origin isolated (`Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`). Game pages send `Cross-Origin-Embedder-Policy: require-corp`, and files behind a valid ticket send `Cross-Origin-Resource-Policy: cross-origin`. Refused requests send `same-origin`. No CORS header is sent.
- A game is never cross-origin isolated itself. Its `Permissions-Policy` denies that, whatever the iframe's `allow` says.
- Use `sandbox="allow-scripts"`, `allow=""` and `referrerpolicy="no-referrer"`, and nothing more.
- Accept one ready message, where `event.source` is the iframe window, `event.origin` is `"null"`, and there is one port.
- **Send `Content-Security-Policy: frame-src <GAME_ORIGIN>` from the page that hosts games.** Without it, a game can navigate its own frame to another site.

## Local environment

```bash
node scripts/isolated-games.ts
```

Build or start Studio with `VITE_GAME_ORIGIN=http://127.0.0.1:8790` to play from it.

It needs macOS and Node 24.2 or later. Studio is `http://localhost:8790`, the game origin is `http://127.0.0.1:8790`, and an Engine stand-in is `http://localhost:8791`. All data is deleted on exit. Before the first write it checks that the configuration has no remote resource, and that the operating system refuses a direct outbound connection from the started processes. This is not strict loopback isolation: the rule allows every local port, so another program on this machine, such as a proxy, stays reachable. There are two synthetic accounts. Their tokens are written to a private file and never printed. Any other token gets 401, and Firebase is never contacted.

`startIsolatedGames()` from the same file does this inside another test. Its `setGrant('a' | 'b', active)` grants and revokes publishing. Set `WRANGLER_REGISTRY_PATH` to the returned `registry` to bind another local Worker to `isolated-games-studio`.

### Response headers without a package

```bash
node scripts/game-origin-headers.ts
```

This runs the real game origin in workerd and compares every response header with a written-out expectation. It starts no browser and uploads nothing: a page without scripts and its records go straight into new local storage. Tickets are issued by the production code with a key made for the run, and the check confirms that none was written to disk.

## Measured browser limits

Measured on 17 December 2026 with Chrome 159.0.8154.107 on macOS, using `scripts/isolated-games-smoke.ts`. A hostile package, obfuscated to pass the upload scan, tried to reach HTTP, WebSocket and UDP receivers on loopback. Results count what arrived at a receiver, because `sendBeacon` returning `true` only means that the request was queued. A control page without isolation reached the HTTP and WebSocket receivers in the same way.

| Attempt | Result |
| --- | --- |
| fetch, XHR, WebSocket, EventSource, beacon, prefetch | Nothing arrived; `connect-src` or `default-src` violations were recorded |
| Remote script, style or image, `data:` image, another package's file | Blocked |
| Inline script, `eval`, worker, subframe, form, popup, `<base>` | Blocked or without effect; nothing arrived |
| Cookies, storage, host page, top navigation, camera, location, fullscreen | Blocked |
| Beacon and keepalive fetch while the host closes the frame | Nothing arrived |
| Navigating its own frame away | Blocked only when the host page sends `frame-src` |
| **WebRTC** | **Not blocked: STUN packets arrived at the UDP receiver** |

CSP3 defines a `webrtc` directive, but adding `webrtc 'block'` changed nothing in this Chrome, so it is not sent. A malicious publisher could use WebRTC to send data out. This is one reason to grant publishing only to trusted authors.

Cross-origin isolation was measured separately with Chromium 153.0.8010.12 and its own sandbox on, using static probe files and the real header function, without a package or a ticket. The host page was isolated, while the game frame had an opaque origin and was not, even with `allow="cross-origin-isolated"`. Its script, stylesheet and image loaded. A wrong host, an author page on the Web host and a player page on the Studio host were refused. A plain page with the Studio policy loaded the author page.

The `frame-src` result was measured on a test host page that sent the policy as a response header. Studio's own policy has only been checked in the built files and in response headers, not with a game in a browser.

Not covered: Safari, Firefox and mobile browsers; WebRTC to addresses outside loopback; a game that uses excessive CPU or memory; and a deployed environment.

How far the test itself was confined:

- The receivers listened on `127.0.0.1`, and the hostile package was only given those addresses.
- The local services could not open a TCP connection to a public address; the operating system answered `EPERM`. Local ports stayed open to them.
- Chrome was not confined by the operating system. Name resolution was limited to `localhost`, but the system proxy setting was not overridden, so this is no proof that the browser had no route out.

Browser runs with packages (`browser` and `limits`) are on hold until the browser itself is limited to the test ports. The `http` part starts no browser.
