# Game host

Shared entry for explore games and the adventure. UE and DOM callers pass only a `pointId`; characters keep their original entry.

```tsx
import { createGameHostAdapter, dispatchPoint, GameHost, PointDirectory, useVisiblePoints } from '@/game-host';

const adapter = useMemo(() => (uid && sceneKey ? createGameHostAdapter({ uid, suspendInput, AdventureEntry }) : null), [uid, sceneKey, suspendInput, AdventureEntry]);

<GameHost adapter={adapter} />        {/* required, mounted once */}
<PointDirectory adapter={adapter} />  {/* DOM entry only; UE calls the functions below */}

const points = useVisiblePoints(adapter, games, covered); // undefined until the first answer
await dispatchPoint(pointId); // resolves on start, rejects with GameHostError
```

- `suspendInput` stops the page's own scene input and returns the function that restores it. The host does not depend on a particular scene renderer.
- One adapter stands for one exploration. Create a new one for every entry, identity or scene change. Replacing it, passing `null` or unmounting `GameHost` closes the session at once, without the exit dialog.
- `adventure:worlds` is visible only when `AdventureEntry` is passed to `createGameHostAdapter`.
- Use `useVisiblePoints` in a component mounted after `GameHost`. Without an installed adapter it lists no games and `dispatchPoint` rejects.
- A list that was read once stays when a later read fails, for example offline, and SWR reads it again when the network returns. Only an answer, or lost access, removes a game.
- The adapter is a plain object (`GameHostAdapter`), so tests and other shells can inject their own.

- The first entry to each `pointId` asks the player to accept a third-party notice before any launch request or frame exists. The answer is kept in memory per player. Callers and tests must expect this `alertdialog`.

## Scenes that send point IDs

A scene such as UE owns its own loading and teardown, and only forwards a stable `pointId`. Bind its messages to the exploration they came from, so that a delayed message cannot open something in the next one:

```ts
useEffect(() => {
  if (!adapter) return;
  return scene.onPoint((pointId) => {
    if (isCurrentAdapter(adapter)) dispatchPoint(pointId).catch(() => undefined); // GameHost shows failures
  });
}, [adapter]);
```

When the exploration ends, set the adapter to `null` before tearing the scene down. This closes the notice, a running launch, the port and the frame, and late results are dropped.

`frame-src` has a single source, `scripts/game-host-vite.ts`. Add any other framed origin there, because a second policy would only narrow the first.

## Server contract

The client uses the existing same-origin `/api` route to Engine with the signed-in player's bearer.

- `GET /api/game-points` returns `{ points: [{ pointId: "game:<uploadId>", kind: "game", title }] }`.
- `POST /api/game-points/launch` takes `{ pointId }` and returns `{ entryUrl }`.
- `entryUrl` must be exactly `<origin>/player/<uploadId>.<launchId>.<epoch>.<expiry>.<signature>/<sha256>/index.html`, where the origin is listed in `VITE_GAME_ORIGINS` and `uploadId` matches the point. The game origin enforces expiry; the browser clock is never consulted.

An empty `VITE_GAME_ORIGINS` disables games: nothing is requested, shown or launched. A configured value also adds those origins and Firebase sign-in as `frame-src` to the policy in `index.html`.

## Protocol v1

The game sends `anify.game.ready` with one `MessagePort` to its parent once. All other messages use that port: the host sends `start` with the `language` of the page (`zh` or `en`), `pause` and `resume`; the game sends `exit`, which only asks the host to show its confirmation. More than 30 messages in a second end the session.

### Games at the table

A game that sends `stage` once is played on a table inside the scene. The host then shrinks its frame to one transparent pixel, keeps the scene running and draws the hint, the buttons, the panel and the way out for every game. A game that never sends `stage` stays a page in its frame. The game sends the whole table with each `show` and gets `pick` and `choose` back. `stage.ts` holds the messages with their limits, and `stage` or `show` with anything else in it ends the session; the console says which part was wrong.

The focus stays in the scene, which passes its keys and the gamepad on as `anify.scene.button`. The first key marks the main button, and the next ones move the mark or press. A new row of buttons has no mark, so a key held for the last row never answers the next.

The frame must stay inside the window. WebKit runs the timers of a cross-site frame outside it only once per second, and with them every computer opponent.

## Tests

```sh
node --experimental-strip-types --test tests/game-host.test.ts
node --run test:e2e -- --project=scene game-host
node --run test:e2e -- --project=scene --project=scene-webkit table # a whole match at the table
```

The browser suite runs the Web app and a synthetic Engine on `127.0.0.1` and the game on `localhost`, so the game is another site for the browser.

On macOS, prefix the browser command with `sandbox-exec -f tests/game-host/loopback.sb` to confine the browser and servers to loopback. A content policy and the frame sandbox do not stop WebRTC, so this is required before running an uploaded package, and only packages from trusted publishers may be run.

To run the Web app against another local Engine, start `tests/game-host/gateway.ts` with `ANIFY_GAME_ENGINE_ORIGIN`, `ANIFY_GAME_GATEWAY_PORT` and `ANIFY_GAME_PLAYER_TOKEN`, then start Vite with `VITE_E2E=1`, `VITE_DEV_PROXY_TARGET` set to the gateway and `VITE_GAME_ORIGINS` set to the game origin. The token stays in the gateway process.
