# Engine and codex-shell integration checks

The browser is a visual client for two server-side authorities:

- Engine Browser API owns canonical save snapshots and game actions.
- codex-shell owns Codex SDK runs, plugin selection, fixed conversations, history, and SSE replay.

Local development runs Engine on `18787`, codex-shell on `28787`, and Vite on `5173`. Vite keeps browser traffic same-origin by forwarding `/api/*` to Engine and `/api/codex/*` to codex-shell.

The production Worker forwards `/api/codex/*` through a private Cloudflare Service Binding and never buffers `text/event-stream` bodies.

Before release, verify:

1. `node --run ci:guard` passes.
2. A new account initializes `anify-save-v2` through `POST /api/v1/player/save`.
3. The chat on Home uses the fixed thread of its character.
4. Adventure opening is submitted once and reconnects to the active run after reload.
5. Battle actions return canonical snapshots; ally chat uses one role plugin and enemy dialogue stays local.
6. `Last-Event-ID` resumes a run without starting or cancelling another run.
