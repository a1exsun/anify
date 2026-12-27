# Published prompt runtime

Prompt wording is [a file of Engine](../../engine/docs/prompts.md), deployed with it. Engine returns the whole bundle only through its private
entrypoint `PublishedPrompts`, which the Worker binds as `ENGINE_PROMPTS`. The Container asks for
`/api/v1/prompts/latest` under the address of Engine, and the Worker answers that request through the
binding (`src/worker/engineEgress.ts`). A run without the Worker, as in the tests, needs an Engine that answers this path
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

`plugins/anify-codex` is the source of the plugin manifests and lightweight remote
instruction entry points. It is not the prompt source. The character entry point in
`shared/anify-character` is kept once and copied into each role plugin by the build. The tests read
`apps/engine/prompts/documents.json`, which is not a runtime default.

GM runs attach the GM workflow plus selected party personas. Character chat attaches
the shared workflow and its personas. An explicit media skill selects only that
workflow. Runtime directories are immutable by content hash so parallel runs never
overwrite one another's skill files; they do not pin conversations to old releases.
