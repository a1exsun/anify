# Companion adventures

A player enters any published world with any published character, one of `GET /api/v1/characters`. Reality remains the single save created by `POST /save`; every pair of world and character has its own separate save, with memories of its own that never mix with those of the chats at home.

## Apartment painting

New reality saves start in the published origin town. Creation and reload leave the prologue unopened. A companion save still starts its own world's authored opening when configured.

With a save, `GET /api/v1/player/save` includes a boolean `pending` for a checked turn and a `prologue` status.

- `available` allows an explicit painting click to POST to `/api/v1/player/prologue`. Engine selects the published area and commits the opening, one turn and a reserved GM thread together. Concurrent clicks reuse the session. Reread the current save after a retry or a conflict.
- `resume` means navigate directly to the existing battle or adventure. Preserve the session, area, return town and thread. A retry returns the current save without advancing it.
- `completed` and `unavailable` disable starting the prologue. A companion save has its own navigation. A new attempt to open an unavailable prologue returns 409.

The apartment can list and launch games from a reality town or an active reality adventure awaiting a choice. The latter requires a valid adventure area and return town. A pending turn, battle or companion slot blocks games. Opening the apartment leaves the stored adventure unchanged.

## Worlds

Each world is published as `worlds:<id>:published`. Engine pages the KV listing for exactly that key shape and ignores `worlds:index`, older key shapes and malformed snapshots.

`GET /api/v1/worlds?language=zh|en` returns a `WorldSummary[]`, or `[]`. A world is listed only when both locales are `available` and its starting town connects to an unlocked adventure area. `POST /adventure/enter`, `POST /save` and `anify_save_initialize` apply the same check, so hiding a world also closes direct entry.

A world ID that begins with `draft-` is a world that is still being built. Studio writes it for the link of the draft, under a new ID after every change, and KV drops it after 30 days. It is entered, read and left like any world, but never listed. Entering one deletes the player's saves in all other drafts. A draft does not hold the player: from inside one, `POST /adventure/enter` leads straight into another world and `POST /adventure/leave` leads out, also during a turn or a battle.

## Player API

All routes are under `/api/v1/player` and need a Firebase bearer. Writes need an `Idempotency-Key`.

| Route | Body | Result |
| --- | --- | --- |
| `POST /prologue` | `{ "active": null }` | Current player save envelope after opening the painting |
| `POST /adventure/enter` | `{ worldId, characterId, language }` | `{ active }`. Read `GET /save` again |
| `POST /adventure/leave` | `{ worldId, characterId }` | `{ active: null }`. Read `GET /save` again |

`POST /action` requires `active`, the save the page was showing, as `{ worldId, characterId }` from its `game.worldId` and `game.companion.id`; `null` means reality, which has no `game.companion`. If it is not the active save, Engine answers 409 and writes nothing.

| Status | `error` | Meaning |
| --- | --- | --- |
| 404 | `character_not_found` | Entering: no published character has this ID. One that is only tried out in Studio counts as none. |
| 404 | `world_not_available` | Entering: not published, malformed, closed or without a playable start. Inside an adventure: the publication no longer exists. Nothing is written and the player can leave. |
| 409 | `active_slot_mismatch` | The request was made for a save that is no longer active. |
| 409 | `slot_changed` | The key, operation, thread or session belongs to another save, or the player switched while the request ran. |
| 409 | `adventure_active`, `adventure_mismatch` | Leave the current adventure first, unless it is in a draft; the adventure to leave is not the active one. |
| 409 | `pending_turn` | Finish the checked GM turn before switching. A draft never answers it. |
| 409 | `world_revision_conflict` | The republished world no longer contains the saved location. |
| 409 | `world_switch_requires_enter` | `POST /save` creates reality only in the world of `HOME_WORLD_ID`. |
| 409 | `save_already_initialized` | `POST /save` never replaces reality. Reset it with `DELETE /save` first. |
| 409 | `save_not_initialized`, `idempotency_key_reused` | Create the reality save first; a key was reused with another body. |

## Saves

`readUserState` returns `{ version, active, worldRevision, save, pending }`. `active === null` is the only test for reality: an entered adventure is active before its first opening, while `save.game.adventure` is still null. `version` is account-wide and increases with every commit, including switches.

The reality save stays in its original `user_state` row and is not written during an adventure. Each adventure keeps its save, pending turn, published revision and character memories. A save keeps the memories of at most 100 characters: the last 500 of each, with at most 1000 characters of text in one. Engine refuses a longer memory or another character and says why. Relations, inventory and the turn log are part of the save. `DELETE /save` removes everything, including adventures.

When the database of an account opens, Engine permanently deletes every stored save that `isCanonicalSave` does not accept, together with its pending turn, memories, bookmarks and receipts, and logs `UNREADABLE_SAVE_DROPPED`. The player starts that save anew and keeps the others. So a stricter check there deletes saves.

`POST /save` creates reality once. A retry with the same key returns the original response without writing; any other request while a save exists is refused, whether it comes from a stale landing page or a double click. `anify_save_initialize` with `force: true` still replaces reality after the player authorizes it, and keeps the adventures.

Reality exists only in the world of `HOME_WORLD_ID`. Both entries default to it and refuse every other world, published or not; `force` does not change that.

Entering again restores the stored save. If the world was republished, Engine continues when the saved location still exists and otherwise reports `world_revision_conflict` without changing the save. Entering also copies the name and description of the character again, in the language of the save. A character that is withdrawn while the player is inside changes nothing in Engine: the save stays, the player can go on and leave, and without a persona the GM voices them. After leaving, entering again needs the character to be published.

Leaving does not need the world: if it was closed, republished or removed, even a pending turn does not hold the player, and it stays with that save. A failed KV read is not a removal: it answers 500 `internal_error` without writing, and a player with a pending turn retries leaving.

## Tool results

A tool that reads (`anify_begin_operation`, `anify_save_get`, a recovered or refused `roll_check`) returns the whole save. Only in a character chat of Shell `anify_begin_operation` returns just the operation ID and the name, profession and gender of the player. A tool that writes returns `save_note` and only the fields it changed, nested like the save: `null` means removed and a list is always complete. A commit leaves out the narration the GM has just sent. If the player changed the save between the check, or the start, and the commit, the commit returns the whole save without `save_note`. Codex gives the model only `structuredContent`; `content` repeats it as compact JSON for clients that read only text.

## Media bookmarks

A player keeps finished images and videos per save at `/api/v1/player/media-bookmarks`. `UserStateDO` stores only the relation (save, task, source session, kind, time) in its own table. The task decides ownership, summary and link on every read; nothing is written to the save, the pending turn or character memories.

`GET` returns `{ active, items: [{ taskId, sourceSessionId, createdAt, kind, summary, url }] }` for the active save, newest first, across all its adventure sessions. `active` is always present, `null` in reality. `createdAt` is ISO 8601. Generated media is signed again on each read and the link, the same for up to 15 minutes, expires after 15 to 30 minutes; the fixed files of a prologue keep the path that the world wrote. If the file is gone, `url` is `null`; if the task itself is gone, `summary` is also empty. Such an item can still be removed.

`POST` takes an `Idempotency-Key` and exactly `{ active, sourceSessionId, taskId, saved }`, and answers `{ saved }`. Read the list again afterwards. A retry with the same key returns its original answer without writing, so `saved` describes that request, not the current state. Adding needs the running adventure session and a finished task with a stored file. Removing works for any session of the same save and never deletes the task.

| Status | `error` | Meaning |
| --- | --- | --- |
| 400 | `invalid_active`, `invalid_media_bookmark`, `invalid_idempotency_key` | `active` was omitted or malformed; a field is wrong or not allowed, such as a title or URL. |
| 404 | `media_not_found` | Not this player's task, or not from the named session. |
| 409 | `active_slot_mismatch`, `slot_changed`, `adventure_session_changed` | The save or adventure session moved on. Read again; do not retry. |
| 409 | `media_not_ready` | The player's own task has no finished file. |
| 409 | `idempotency_key_reused` | The key was used with another body. |
| 503 | `media_unavailable` | This environment has no adventure media service. |

`DELETE /save` removes all relations in the same transaction. `anify_save_initialize` with `force: true` removes those of reality only.

## GM runs

A run can outlive the save it was started for. Engine binds operation IDs, GM threads and adventure sessions to their save and refuses both reads and writes from any other.

To cover a run whose first call arrives late, `explore.enter` and an unbound prologue write `save.game.pendingGmThreadId`. A companion adventure that a client without a thread starts, such as native Codex, keeps it until a Shell run binds it. Web must start that run with `thread: { id: pendingGmThreadId }` instead of `mode: "new"`. A companion adventure accepts no other Shell thread.

`save.game.companion` is `{ id, name, description }`, where `id` is always the character ID. `adventure.partyCharacterIds` contains only the companion; the world's initial party does not join. If a character of the world names the companion as its `characterId`, the companion is that person, and the party contains the ID that the world gives them. Otherwise it contains the character ID.

During an adventure, MCP results that carry the whole save, start it or roll a check add `party` with both identities, and Engine appends them to image and video prompts. `party.companion.id` is the ID in the party, under which their relation is stored, and `party.companion.characterId` the character ID, under which their persona and memories are.

## Isolated local fixture

`tests/helpers/local-engine.ts` runs the real Worker in workerd without reading `wrangler.jsonc`. It refuses non-local bindings before writing, stores data in a temporary directory removed on exit, and answers or refuses every outbound request in process. Two synthetic accounts use the normal Firebase verifier with a key generated for that run.

```sh
FIXTURE_PORT=18979 FIXTURE_CORS_ORIGIN=http://127.0.0.1:5173 node --experimental-strip-types tests/helpers/local-engine.ts
```

It prints the URL and the path of a private `session.json` with `tokens.A`, `tokens.B` and the seeded reality saves in `original`. `tokens.C` belongs to an account without a save. `FIXTURE_WORLDS=<file>` adds published snapshots as `[{ "key": "worlds:<id>:published", "value": "<json>" }]`.

Renders finish inside the fixture: it answers the media service with a sample file, and the real task alarm stores it in local R2 within a few seconds. To create a finished task for a seeded account in its active save:

```sh
node --experimental-strip-types tests/helpers/engine-client.ts <session.json> <A|B|C> <image|video>
```

It opens an adventure if none is running and prints `{ active, sourceSessionId, taskId, kind, url }`. In `world-two`, a world with a prologue, it plays the steps up to the unlocking step and returns the fixed file. The command accepts only a `127.0.0.1` session.
