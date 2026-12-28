# Anify Web

The website that players open, and the Cloudflare Worker that serves it. Players sign in, chat with their companions, play text adventures and
battles, and enter the apartment, from which they reach the rooms, the adventures and the mini-games. It is made for a phone held upright;
wider screens work too.

The rules and the saves belong to [Engine](../engine/README.md), the conversations to [codex-shell](../codex-shell/README.md), and the apartment
is a page of [its own](../ue/README.md) in a frame. This app shows them. Its Worker passes requests on to them and signs AI programs in,
which play at `/mcp` and build rooms and worlds at `/studio/mcp`.

The images in `public/` are not covered by the code license. All rights reserved, see [ASSETS.md](ASSETS.md).

## Run and check

`node --run dev` in the [root of the repository](../../README.md#运行) starts the whole product. In this directory:

```sh
node --run test      # unit tests, no variables needed
node --run ci:guard  # these tests, unused code, types, build and render boundary; needs the nine variables below
node --run test:e2e  # browser tests
```

After a change to `wrangler.jsonc`, `node --run cf-typegen` updates the types of the bindings.

## Folders

| Folder | Content |
| --- | --- |
| `src/routes` | The pages, one file for each address |
| `src/components`, `src/hooks`, `src/stores`, `src/lib` | Parts of the pages, their state, and the calls to the other services |
| `src/create` | Creating in the game: the AI that a player connects, the conversation with it, and the pages where it builds a room or writes a world, with photos of the player. The same AI can also answer in the chats and the adventures, where `src/lib/codex-shell/ownModel.ts` asks it for codex-shell. The conversation stays in this browser, by account and draft, after every step |
| `src/adventure-entry` | The way into an adventure from anywhere |
| `src/explore-ue` | The frame of the apartment, see its [README](src/explore-ue/README.md) |
| `src/game-host` | The frame of the mini-games, see its [README](src/game-host/README.md) |
| `src/i18n` | Every text, in Chinese and English |
| `src/dev` | The debug tools of the local start |
| `worker`, `server` | The Worker, and the sign-in of AI programs |
| `games` | Mini-games, each a package of its own |
| `tests`, `e2e` | Unit tests and tests of the frames, the local start and Preview; browser tests of the pages |

More: [sign-in and tokens](FIREBASE_AUTH_FLOW.md), [browser tests](docs/local-browser-e2e.md), [mobile release checks](docs/mobile-launch-readiness.md),
[where text comes from](docs/text-source-contract.md), [what may not be in a page](docs/render-boundary.md).

## Variables

`node --run dev` in the [root of the repository](../../README.md#运行) sets all of them. This section is for builds, and for running Web alone in this directory.

These nine are required. For a check or a test any value will do, such as the ones in [verify.yml](../../.github/workflows/verify.yml). The first six come from the configuration of a Firebase web app: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_PROJECT_ID` and `VITE_FIREBASE_STORAGE_BUCKET`. The other three are addresses, without a path or a slash at the end:

| Variable | Purpose |
| --- | --- |
| `VITE_WEB_ORIGIN` | Address of the deployed Web, the only page that may open the deployed apartment scene |
| `VITE_STUDIO_ORIGIN` | Studio, for the link on the save page and for the drafts of rooms and worlds |
| `VITE_ADVENTURE_MEDIA_ORIGIN` | Engine origin that links pictures and videos (its `ANIFY_MEDIA_ORIGIN`). Apart from the files of a world, which are paths of Web itself, the page may load them only from there |

The others are optional. Set them in the shell or in `apps/web/.env.local`:

| Variable | Purpose | When empty |
| --- | --- | --- |
| `VITE_DEV_PROXY_TARGET` | Address of Engine for `node --run dev` and `node --run preview` | They stop and name it. A build does not need it |
| `VITE_CODEX_SHELL_PROXY_TARGET` | Address of codex-shell for the same two | They stop and name it. A build does not need it |
| `VITE_WEB_WORKER_PROXY_TARGET` | Web Worker that answers `/mcp` and its sign-in for `node --run dev` | `/mcp` and its sign-in are not available |
| `VITE_GAME_ORIGIN` | Origin of the isolated site, which serves `games.json` and the [mini-games](games/README.md) | No mini-games |
| `VITE_UE_SCENE_URL` | Address of the apartment scene | The explore page says that the scene is unavailable |
| `VITE_SENTRY_DSN` | [Error reports](#error-reports) to Sentry | No reports, and no code of Sentry in the build |
| `VITE_ENVIRONMENT` | Environment named in the reports | The Vite mode, such as `development` |
| `VITE_RELEASE_SHA` | Commit named in the reports and in the scene diagnostics | No commit in the reports, `local` in the diagnostics |

## Error reports

With `VITE_SENTRY_DSN`, Web sends errors to Sentry, and nothing else: no visits, timings or recordings. `src/lib/observability` holds all of it.

- **What is sent**: the kind of the error and its place in the code, the browser and system, the path of the page, and the last requests and pages as paths. IDs in a path become `:id`, and every other site becomes `external:`. The text of an error is only sent when the browser wrote it about the code, because others may quote the player or the story. [`clean.ts`](src/lib/observability/clean.ts) lists what may leave the phone, and everything else stays. Sentry is asked not to store the IP address.
- **A scene that fails** is sent with the code that the failure page shows.
- **A page that ended in the scene**: iOS ends a page that takes too much memory without telling it. The page therefore notes every second that it is in the scene and in front, and removes the note when it goes to the background, loads again or closes. The next page that finds a note of the last five minutes sends the step, the seconds and the size of the screen. It cannot tell such an end from a browser that the system or the player ended in front, or from a phone that was off for less than five minutes. An end that is noticed later is not sent.
- **When**: the code of Sentry loads three seconds after the first page, or at once when there is something to send. A page that closes before that, or that is offline, loses its errors. An error in a script that the browser cannot read at all is not seen.

Every build publishes its source maps, so that Sentry can show the lines of the public code. Browsers load them only for their developer tools, and the installed app does not store them.
