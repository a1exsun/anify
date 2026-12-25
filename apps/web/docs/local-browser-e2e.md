# Local Browser E2E Flow

This project has a local Playwright browser flow for the main Anify web paths. It runs against a deterministic E2E mode and mocked game API responses, so it can be used after local changes without depending on Firebase auth or a live game server. Every pull request runs the same suite in shards, see the `web-e2e` job of `verify.yml`.

## Commands

Run the browser E2E suite from `apps/web`:

```bash
pnpm run test:e2e
```

Useful variants:

```bash
pnpm run test:e2e:headed
pnpm run test:e2e:debug
pnpm run test:e2e -- --list
```

Run the full local verification chain:

```bash
pnpm run verify:local
```

The full chain runs:

```text
pnpm run test
pnpm run typecheck:app
pnpm run typecheck:test
pnpm run build
pnpm run lint:boundary
pnpm run test:e2e
```

## Engine and codex-shell integration

The checked-in browser suite stays deterministic. Before release, run Engine and codex-shell locally and follow `docs/real-backend-e2e.md` to verify the authenticated save and SSE contracts without restoring a second browser-side runtime.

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

## Known defects

A test marked `test.fixme` describes the wanted behavior of a known product defect and does not run. Remove the mark together with the fix.

## E2E Mode

The Playwright web server starts Vite with:

```text
VITE_E2E=1
TSR_ENABLE_ROUTE_GENERATION=false
```

In development E2E mode, the app uses a deterministic auth user and Playwright route mocks for game/world/save APIs. The E2E mode is gated by `import.meta.env.DEV`, so production builds do not enable the fake auth path.

## Artifacts

Playwright output is written to:

```text
../output/playwright
../output/playwright-report
```

## Mobile Launch Lane

Run from `apps/web`:

```bash
pnpm run test:e2e:mobile
```

This lane runs `e2e/mobile-layout.spec.ts` on the Playwright projects `iphone` (WebKit) and `pixel` (Chromium), as `web-e2e` does for every change. Install both browsers once with `./node_modules/.bin/playwright install chromium webkit`. It verifies:

- No horizontal overflow on launch-critical routes.
- Dock, input, music button and scene status stay inside the viewport. On `/explore` the dock, music button and status never cover each other.
- Bottom inputs remain visible after focus.
- Character, inventory, task and map panels open from the top dock, fit and close.
- A phone without WebGPU gets a notice with a way home.

For a release candidate, run:

```bash
pnpm run verify:mobile
```
