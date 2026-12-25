# Published prompt runtime

Prompt wording is authored in Studio and served by Engine's authenticated
`/api/v1/prompts/latest`. Every run checks the current published head, including
resumed conversations. Conditional HTTP reads reuse only the identical current
bundle. An unavailable authority or corrupt release fails the run; there is no
bundled prompt fallback.

The host downloads and verifies one SHA-256 document bundle, writes native skill
files under `CODEX_HOME/anify-prompts/<hash>/.agents/skills`, and makes that directory
the thread's current working directory. It refreshes the native skill catalog and
attaches canonical discovered paths explicitly. This is required by the locked
Codex runtime; arbitrary undiscovered skill paths are silently ignored by Codex.
Host rules and turn templates come from the same bundle. Existing Codex thread IDs
and snapshots remain intact; a publication changes instructions on the next run.

`plugins/anify-codex` is the source of the plugin manifests and lightweight remote
instruction entry points. It is not the prompt source. The character entry point in
`shared/anify-character` is repeated in each role plugin; change all copies together. `tests/fixtures/host-prompts.json` is a
frozen migration fixture for assertions, not a runtime default.

GM runs attach the GM workflow plus selected party personas. Character chat attaches
the shared workflow and its personas. An explicit media skill selects only that
workflow. Runtime directories are immutable by content hash so parallel runs never
overwrite one another's skill files; they do not pin conversations to old releases.
