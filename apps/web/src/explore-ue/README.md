# Embedded UE scene

The player opens one apartment at `/explore`. Area, scene, world metadata and legacy query strings never select a renderer. Leaving destroys the iframe and closes its port. A return in the same document restores the last anchor for that account.

## Configuration

`VITE_UE_SCENE_URL` is one canonical URL. Preview accepts only `https://ue-preview.anify.ai/?sw=0` or an empty setting. The query disables the UE service worker. Empty configuration displays an unavailable message. Local fixtures may use HTTP loopback.

Only `https://preview.anify.ai` can obtain an apartment session. The authenticated host posts a Firebase ID token to the fixed apartment session endpoint and waits for HTTP 204 before mounting. It renews every ten minutes. Failure tears down the frame. The host CSP restricts frames without setting a connection restriction.

The UE origin must send `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, `Cross-Origin-Resource-Policy: cross-origin` and `frame-ancestors` with the Web origin.

`bridge.ts` is the message contract. UE receives display points only. Every `pointId` that comes back is checked against the current list and the current adapter before it reaches the shared game host.

## Isolation and sign-in

UE needs shared memory, so a configured build isolates every document except `/login` and `/register`. `scripts/explore-ue-vite.ts` sends the headers locally and writes `_headers` for the Worker. Three rules keep sign-in working:

- Moving to or from a login page loads a new document. The way back is always `/`, and no token leaves Firebase's own storage.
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
node_modules/.bin/playwright test --config playwright.explore-ue.config.ts
node_modules/.bin/playwright test --config playwright.explore-ue-build.config.ts
```

Both browser suites use synthetic pages and identities on loopback. `tests/explore-ue/measure.ts` runs a real UE package and records first frame, exits and process memory. Set `ANIFY_CHROMIUM_PATH` to use a browser other than the one Playwright expects.

## Painting and progress

The painting uses the authenticated save envelope. A battle resumes directly. A running adventure or companion save continues without opening a new session. Only an explicit start from an available save posts to `/api/v1/player/prologue` with the null active slot and a caller-owned idempotency key. The host checks the returned session against a fresh save read before showing the nine opening images. Pending turns and battle saves lock switching and games. Closing the apartment never leaves a save.
