# Studio-managed prompts

Engine owns the prompt registry. Studio administrators edit its draft through
`/api/v1/prompts/admin/state` (GET/PUT, optimistic `expectedRevision`), inspect
`admin/history` and `admin/history/:revision`, and POST `admin/publish`.
The Studio UI proxies these routes under `/api/admin/prompts/` using the original
Firebase bearer. Static E2E tokens and ordinary members cannot administer prompts.

D1 `PROMPT_DB` shares Preview's content database. `prompt_registry` holds the draft
and published head; `prompt_revisions` retains saved snapshots. Each complete
published document array is immutable KV data at `prompts:release:<sha256>`.
Publication writes the object before switching D1's head. Runtime reads use a
primary D1 session on every request, then read and verify the exact KV object.
A missing object fails explicitly; there is no old-version fallback. KV propagation
can briefly delay availability of a newly published object.

All subsequent runs adopt the latest published version, including existing threads
and operation recovery. Engine resolves tool descriptions and recovery/rule advice
from that version. The whole bundle leaves Engine only through the entrypoint `PublishedPrompts`,
which has no public address and which Shell binds; it supports conditional requests. `anify_prompt_get` returns selected current documents that have a
`filePath`, which are the instruction files of the plugins, exactly as they were published.
They name each other by ID, for example `gm.reference.orchestration`, because no reader opens files; publishing refuses relative links and file paths.
Any other ID, such as `host.*`, is unknown to it. Direct plugins are only bootstrap entry points.
Shell downloads the latest bundle, materializes native `.agents/skills` under an
immutable hash directory, sets the run cwd, and explicitly attaches discovered skills.
Old local directories do not select old releases and are not an authoring source.

The live text is only in Studio: author every change there, on top of the latest draft.
`prompts/documents.json` is the only copy of the documents in this repository. The tests, `node --run dev`
and a new environment start from it. Never overwrite a running environment from it. After a publication, replace
it with the `documents` of `admin/state` while no newer draft is saved, except `host.adult`:
this repo is public, so that text stays a placeholder here, which `node --run hygiene` checks. The `promptHash` of the file
therefore never equals the published one; compare the other documents one by one.
`node --run db:migrate:preview` only creates the tables. In a new environment, import
`prompts/documents.json` as the first draft ([steps](../../../docs/self-hosting.md#4-first-world-and-prompts)).
An administrator then writes the text of `host.adult` in Studio and publishes; until then prompt reads fail.
Run the migration with an operator credential before deploying. The
Engine deploy credential needs Worker deployment access, not D1 administration.
Preview smoke tests verify the published registry after deployment. Studio migration 0005
supplies the users.role authorization schema and must be applied first.

Prompt text is data, never executable template code. Publishing validates required
slots, variables, skill names, file paths and that no document links to a file. Tool schemas,
authentication, state transitions, numerical rules and response validation remain code.
