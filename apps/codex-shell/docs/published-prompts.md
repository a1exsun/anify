# Published prompt runtime

Prompt wording is [a file of Engine](../../engine/docs/prompts.md), deployed with it. Engine returns the whole bundle only through its private
entrypoint `PublishedPrompts`, which the Worker binds as `ENGINE_PROMPTS`. The Container asks for
`/api/v1/prompts/latest` under the address of Engine, and the Worker answers that request through the
binding (`src/worker/engineEgress.ts`). A run without the Worker, as in the tests, needs an Engine that answers these paths
itself, which only the fixture `apps/engine/tests/helpers/local-engine.ts` does. Every run asks for the current bundle, including
resumed conversations. Conditional HTTP reads reuse only the identical current
bundle. If Engine does not answer or the hash does not match, the run fails; Shell has no
prompts of its own. `host.adult` is missing from the bundle while the installation has no text for it, and Shell then skips it.

The host downloads and verifies one SHA-256 document bundle, writes native skill
files under `CODEX_HOME/anify-prompts/<hash>/.agents/skills`, and makes that directory
the thread's current working directory. It refreshes the native skill catalog and
attaches the discovered paths, because Codex silently ignores a path it has not discovered.
Only Codex reads these files. The model gets the attached skills as text and the other documents by ID through
`anify_prompt_get`.
Host rules and turn templates come from the same bundle. Existing Codex thread IDs
and snapshots remain intact; a deployment of Engine changes instructions on the next run.

`plugins/anify-codex` is the source of the plugin manifest and lightweight remote
instruction entry points. It is not the prompt source. The tests read
`apps/engine/prompts/documents.json`, which is not a runtime default.

A run attaches one workflow: that of the GM, that of a character chat, or the media skill that a message to the GM names.
The personas are not skills but text of the turn. The Container asks for each one at `/api/v1/personas/<character ID>`,
which the Worker answers through the same binding, and which returns 404 where nobody has the ID. The Worker asks the same
question before it accepts a run. Runtime directories are immutable by content hash so parallel runs never
overwrite one another's skill files; they do not pin conversations to old releases.
