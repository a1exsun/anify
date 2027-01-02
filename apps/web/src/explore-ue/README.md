# Embedded UE scene

The player opens one apartment at `/explore`. Area, scene, world metadata and query strings never select a renderer. Leaving destroys the iframe and closes its port. A return in the same document restores the last anchor for that account.

## Configuration

`VITE_UE_SCENE_URL` is one canonical URL. A deployment sets it to `https://<UE_HOST>/`, or leaves it empty without that variable. Empty configuration displays an unavailable message. `node --run dev` sets it to the scene on this machine, over HTTP on another port of localhost, which needs the same session.

Only the page at `VITE_WEB_ORIGIN` can obtain an apartment session. The authenticated host posts a Firebase ID token to `/session` of the scene and waits for HTTP 204 before mounting. It renews every ten minutes. Once the apartment runs, a renewal without an answer keeps it open and is tried again after one minute. A refused renewal or another account tears down the frame. The host CSP restricts frames without setting a connection restriction.

The UE origin must send `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, `Cross-Origin-Resource-Policy: cross-origin` and `frame-ancestors` with the Web origin.

`bridge.ts` is the message contract. UE receives display points only. Every `pointId` that comes back is checked against the current list and the current adapter before it reaches the shared game host.

A room opens inside the scene instead. After `activate` with `room:<id>` the page downloads the model from `/r2/` and hands its bytes over; the scene keeps running meanwhile. A newer choice, another account or leaving the page drops the download. Engine lists the rooms at `GET /api/v1/rooms`. `/explore?room=<link ID>` puts a draft from Studio in front of them, as `room:draft:<id>`; without an answer of Studio the apartment opens as usual. `/explore?world=<link ID>` opens the painting over the page instead, with the draft of a world first in its list; it needs no scene, so it also works on a device that cannot run one. The point `room:new` of kind `create` has a place of its own in the scene and not an entry at the door; `activate` with it leaves the apartment for `/create/scene`, and the scene gets no room.

A game at the table works in the same way. `openTable` sends the model and the opponents, the scene answers `staged`, and from then on it gets each `show` and sends `pick`. A scene without `staged` or with `ok: false` gives the apartment back. `leave` from the scene only asks the page, which confirms with the player first.

## Controls

The page draws every control over the picture, and the scene draws none. `ExploreDock` opens its panels over the scene and pauses it. `SceneSettingsPanel` keeps the settings on the device and sends them with each change. `prompt` carries the place of the thing that the player can use, and its button follows it. `seated` and `list` open the games of the computer and of a cabinet, or the rooms behind a door; the games of the computer stay until the player closes them, and then `stand` lets the player get up.

With `device: touch` the page lays a movement stick, round buttons and the drag that turns the camera over the picture. In a pause the gamepad goes through the open panel with `button`.

## Isolation and sign-in

UE needs shared memory, so a configured build isolates every document except `/login` and `/register`. `scripts/explore-ue-vite.ts` sends the headers locally and writes `_headers` for the Worker. Three rules keep sign-in working:

- Moving to or from a login page loads a new document. The way back is `/`, or the page that asked for the login: `/authorize` or the link of a draft. No other address is accepted, and no token leaves Firebase's own storage.
- An isolated page starts Firebase without its popup resolver, because phones and Safari would otherwise load a frame that isolation blocks.
- The service worker never answers login pages, because its cached page carries the isolation headers.

Cross-origin images need `Cross-Origin-Resource-Policy`, or CORS together with `crossOrigin="anonymous"`.

## States

| `data-testid` | Meaning |
| --- | --- |
| `explore-ue` | The scene. `data-state` is `loading` or `playable`; `data-paused` is true while a panel, game or selector covers it. |
| `explore-ue-failed` | UE ended. `data-code` names the cause. Offers a return home and a retry for transient errors. |

A browser without isolation or WebGPU, or a UE page that reports `unsupported`, shows a compatibility message and a return home action.

## Tests

```sh
node --experimental-strip-types --test tests/explore-ue.test.ts
node --run test:e2e -- --project=scene explore-ue
node --run test:e2e:build
```

Both browser suites use identities made for the test and the stand-in page of `tools/local/scene`, which `node --run dev` shows without a web package. `tools/local/ue.test.ts` runs the real scene Worker in the engines of Chrome and Safari.

## Painting and progress

The painting uses the authenticated save envelope. A battle resumes directly. A running adventure or companion save continues without opening a new session. Only an explicit start from an available save posts to `/api/v1/player/prologue` with the null active slot and a caller-owned idempotency key. The host checks the returned session against a fresh save read before showing the nine opening images. Pending turns and battle saves lock switching and games. Closing the apartment never leaves a save.
