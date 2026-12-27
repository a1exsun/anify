# Prompts

`prompts/documents.json` is the source of every prompt. It is part of the Worker, so a prompt changes and rolls back with a
deployment of Engine, and a change is reviewed like code. `worker/prompt-contract.ts` checks it in the tests and again when
Cloudflare starts the uploaded version: a broken document stops the deployment.

All runs use the deployed prompts from their next turn on, including existing threads and operation recovery. The whole bundle
leaves Engine only through the entrypoint `PublishedPrompts`, which has no public address and which Shell binds. Its ETag is the
hash of the content. [Shell's side](../../codex-shell/docs/published-prompts.md) turns it into skills.

`anify_prompt_get` returns the instruction files of the plugins, which are the documents with a `filePath`, and the personas, exactly
as they are in the file. They name each other by ID, for example `gm.reference.orchestration`, because no reader opens files; the
check refuses relative links and file paths. Any other ID, such as `host.*`, is unknown to it. Direct plugins are only bootstrap
entry points.

A persona is the document `persona.<character ID>`, for now. `personaDocument` in `worker/prompt-contract.ts` is the only code that
knows this, and Shell asks `PublishedPrompts` for `/api/v1/personas/<character ID>`. No code lists the characters.

Prompt text is data, never executable template code. The check covers required slots, variables, skill names and file paths. Tool
schemas, authentication, state transitions, numerical rules and response validation remain code.

## Private texts

This repository is public, so the text of `host.adult` is a placeholder here, which `node --run hygiene` checks. An installation
keeps its own text in the KV namespace `WORLD_DATA` under `prompts:private`, as JSON from ID to text:

```json
{ "host.adult": "…" }
```

It replaces only documents that are placeholders here. Without it, Engine leaves `host.adult` out and the setting for adult
content changes nothing. If KV cannot be read or the value is invalid, reading prompts fails, because a placeholder must never
reach a model. Engine never puts the text into a log or an error. To set it, write the JSON to a file outside the repository and run this in
`apps/engine`, with [the settings filled in](../../../docs/self-hosting.md#2-fill-in-the-settings):

```sh
node_modules/.bin/wrangler kv key put prompts:private --path <file> --binding WORLD_DATA --env preview --remote
```

A new text is used within about a minute, without a deployment.
