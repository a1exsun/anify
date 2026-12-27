# Local Browser E2E Flow

This project has a local Playwright browser flow for the main Anify web paths. It runs against a deterministic E2E mode and mocked game API responses, so it can be used after local changes without depending on Firebase auth or a live game server. Every pull request runs the same suite in shards, see the `web-e2e` job of `verify.yml`.

## Commands

Install the browsers once, then run everything from `apps/web`:

```bash
./node_modules/.bin/playwright install chromium webkit
node --run test:e2e
```

Everything after `--` goes to Playwright, for example:

```bash
node --run test:e2e -- --project=chromium
node --run test:e2e -- e2e/main-flows.spec.ts --headed
node --run test:e2e -- --list
```

`playwright.config.ts` starts every server a test needs. `ANIFY_E2E_PORT` moves the app to another port; the synthetic pages and services follow 1000, 2000, 3000 and 4000 above it, so parallel runs can use neighbouring ports. Every port has its own dependency cache and its own output folder `test-results/<port>`, so `node --run dev` can stay open too. `playwright-report` holds the run that ended last.

The project `scene` covers the page around the UE scene (`tests/explore-ue`) and the mini-game frame (`tests/game-host`) against synthetic pages. `tests/explore-ue-build` needs production builds, for the installed app, cross-origin isolation and account changes, and has its own command, which makes them:

```bash
node --run test:e2e:build
```

Before pushing, also run `node --run ci:guard`: unit tests, type checks, build and boundary check.

## Engine and codex-shell integration

The checked-in browser suite stays deterministic. Before release, run Engine and codex-shell locally and follow `docs/real-backend-e2e.md` to verify the authenticated save and SSE contracts.

## Covered Flows

The Playwright suite in `e2e/main-flows.spec.ts` covers:

- Adventure page loading with deterministic narrative state.
- Equipment page equip action and equipped slot update.
- Inventory equipment and consumable tabs, including using a healing potion.
- Adventure encounter battle start, attack action, and return to adventure after resolution.
- The map panel of the dock, and every way from home through the painting back into an adventure or battle.

## Companion adventures

`e2e/adventure-entry.spec.ts` covers the world and companion selector against an in-process backend. `e2e/adventure-entry-engine.spec.ts` and `e2e/adventure-notices.spec.ts` run the same Web against the real Engine of `apps/engine`, so its dependencies have to be installed.

Both block every request that is not loopback, replace Firebase authentication with a fake account, and fail on any unmocked API call. Codex Shell is always simulated. In the two Engine files, media tasks, files, signed links and bookmarks come from that Engine; its own fixture only stands in for the renderer.

## E2E Mode

The Playwright web server starts Vite with:

```text
VITE_E2E=1
```

In development E2E mode, the app uses a deterministic auth user and Playwright route mocks for game/world/save APIs. The E2E mode is gated by `import.meta.env.DEV`, so production builds do not enable the fake auth path.

## Debug Panel

`node --run dev` in the root of the repository adds a panel to the page (`src/dev`). A phone-sized window has a yellow handle on its right edge; from 900 x 600 on, the panel stands beside a frame that is 390 px wide and holds the page. A script that presses controls of the page therefore uses a phone-sized window, or `page.frameLocator('iframe[name="anify-page"]')`.

`window.__anify` offers the same in the console and to scripts, in both layouts:

| Call | Result |
| --- | --- |
| `read()` | Page, state, account, save, apartment frame rate, recent tool calls and errors as plain data |
| `jump(id)`, `again()`, `reset()` | Go to a state, back to the last one, or to a new player |
| `signIn()` | Sign in to the test account |
| `send('battle')` | Send a phrase of `phrases` by its name, or any text, in the open conversation |

Every control has a fixed test id: `dev-panel-open`, `dev-panel-close`, `dev-jump-<state>`, `dev-again`, `dev-reset`, `dev-sign-in` and `dev-send-<phrase>`; every value is in `dev-<name>`. No build contains any of it, which `node --run check:local-code` checks.

## Mobile Launch Lane

`e2e/mobile-layout.spec.ts` runs on three phones, the projects `iphone` (WebKit), `compact` (320 px wide) and `pixel` (both Chromium), as `web-e2e` does for every change:

```bash
node --run test:e2e -- --project=iphone --project=compact --project=pixel
```

It verifies:

- No horizontal overflow on launch-critical routes.
- Dock, input, music button and scene status stay inside the viewport. On `/explore` the dock, music button and status never cover each other.
- Bottom inputs remain visible after focus.
- Character, inventory, task and map panels open from the top dock, fit and close.
- A phone without WebGPU gets a notice with a way home.
