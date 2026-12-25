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
from that version. The authenticated `GET /api/v1/prompts/latest` supports conditional
requests; `anify_prompt_get` returns selected current documents and converts relative
reference links into prompt IDs. Direct plugins are only bootstrap entry points.
Shell downloads the latest bundle, materializes native `.agents/skills` under an
immutable hash directory, sets the run cwd, and explicitly attaches discovered skills.
Old local directories do not select old releases and are not an authoring source.

`prompts/initial-documents.json` and migration 0006 are frozen migration/test inputs,
not editable runtime defaults. The tests also read `prompts/updates/`. The live text is
only in Studio: author every change there, on top of the latest draft, and never
overwrite it from either source.
`node --run db:migrate:preview` creates the registry with that first seed as its head, but
does not upload the release it names, and the seed no longer passes validation. In a new
environment, an administrator therefore saves the documents of an existing environment
as the draft and publishes them; until then prompt reads fail.
Run the migration with an operator credential before deploying. The
Engine deploy credential needs Worker deployment access, not D1 administration.
Preview smoke tests verify the published registry after deployment. The existing Studio migration 0005
supplies the users.role authorization schema and must be applied first.

Prompt text is data, never executable template code. Publishing validates required
slots, variables, skill names, file paths and Markdown references. Tool schemas,
authentication, state transitions, numerical rules and response validation remain code.
