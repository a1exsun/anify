# Prompt administration

Open Administration → Prompts as a Studio administrator. The editor supports
search/category filtering, creating and deleting draft documents, Markdown editing,
saved-version comparison, revision history, and restoring historical content into
a new draft. Save does not change the runtime. Publish validates the complete bundle
and makes all subsequent runs use that latest version, including existing chats.

The UI sends the Firebase bearer through `/api/admin/prompts/*` to Engine.
Engine independently checks the administrator role; the browser cannot grant roles.
The registry and publication logic live in `apps/engine`. Skill paths and template
variables for required runtime slots are checked on publication. A stale draft is
rejected with a conflict instead of overwriting another administrator's work.

Use only explicitly authorized Preview administrators and test data. The standard
Preview deployment uses the existing Engine service binding.

Deployment credentials are scoped to Worker deployment. Apply pending schema
migrations with `node --run db:migrate:preview` using an operator credential before
rollout; Engine prompt initialization is documented in
[prompt-registry.md](../../engine/docs/prompt-registry.md). Studio's
health endpoint checks the required authorization schema, and deployment smoke
requires `schemaReady: true` before accepting the release.
