# Rooms, worlds and characters

The AI of a user builds a room or a world live on the user's phone, and [a character](#characters) in the game. All are only data in the format of `packages/module-contract`: a room is
`room.json`, `room.glb` and `preview.jpg`, a world is `world.json` and its `pictures/`,
a character is `character.json`, `portrait.webp` and, if it has a 3D model, `model.glb`. The code that the AI writes runs on that phone and nowhere
else. Worlds can also be written in the editor of Studio.

| Address | For |
| --- | --- |
| `POST /mcp` of Studio | The tools `open`, `run` and `submit` and the page for chats, with a Firebase token. Web offers them with its own sign-in under `/studio/mcp` |
| `/room/<key>`, `/world/<key>` of the isolated origin | The page on the phone, the files of the draft, saving, and the WebSocket on which `run` sends its code. Studio answers 404 here |
| `/room/<id>/…`, `/world/<id>/trial` of Studio | Only what a trial in the game reads. The trial of a world publishes the draft to try it out and names it, or answers 404 while it has issues |
| `/world/<id>/cover` of Studio | The cover for the list of drafts, when it is a picture of the world itself. Of the pictures, the ID leads to this one alone |
| `/character/<id>/…` of Studio | The portrait and the trial of a character |
| `/api/drafts` of Studio | The drafts of a player for the page in the game, with a Firebase token: list, begin a room, a world or a character, open, submit and delete, read and save a character, and [choose where a room stands](#places). Web passes on `/api/studio/drafts` and nothing else of Studio. A refusal is a code in `error`, listed in `worker/modules/drafts.ts` and `submit.ts` |
| `POST /github` of Studio | The webhook of the GitHub App |

The isolated origin is the [site](../README.md#isolated-site) that also serves the games, `GAME_ORIGIN`, so code that an AI wrote never runs on the site where people
sign in. Its Worker passes the addresses with a key on to Studio through a binding. While
`GAME_ORIGIN` is missing or on the site of Studio, the three tools say that rooms and worlds are off, and why. The policy of a page reaches everything that its code asks for, except WebRTC, which
the page takes away before any code runs. It names the one script of the page, so nothing runs in a frame that the code adds.

A draft is one `ModuleDraft` object with two names. Whoever has the **key**, 43 characters, can change the draft and be the phone. The **ID**, 32
characters of the SHA-256 of the key, only lets players try the draft out: the game, its saves, D1 and the tools know nothing else. The object
keeps the key, so that `open` can give the link to the owner again. Only the owner can call `run` and `submit`, and Studio answers for a draft of somebody else as for one that does not exist. An account has at most 20 drafts,
a draft at most 200 runs over the MCP. One that was never submitted is deleted after 30 days without a change; the others stay until their owner deletes them in the game, which takes nothing out of the repository. Never write the key into a log or a pull request; the Worker
keeps no log of the requests themselves, because their addresses hold it.

A draft has a version, which rises with every save. Several pages may show the same draft, but only the last one runs code. The
others say so and stay as they are until the user presses their button. `run` sends it the version,
so a page with an old one first reads the draft again, and Studio refuses to save over a version that the page has not seen. A run that waited
more than 50 seconds for the ones before it is not executed, because its AI has most likely given up and sent it again.

An app that supports [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) shows the draft right in the chat: `open` names the resource
`ui://anify/live.html`, the same page for both kinds. It has no address of its own, so it takes the link from the answer of `open` and then uses
the same files and the same WebSocket as the page on the phone. `chatPage` in `worker/modules/mcp.ts` writes the only address into it whose drafts it
accepts, and declares the same one to the app, which blocks all others. In other apps `open` just gives the link.
Apps may keep the page, so give it a new `ui://` address whenever the page and the Worker stop understanding their older versions.

`open` begins a room or a world and returns the guide for this kind, so the instructions of the server stay short. For a room, it needs a [place](#places), and the guide follows from that.

A world is tried out as a world of its own. Only the last version that was tried out exists: the one before goes when the next one is made, and all go with the draft. Studio stores the version without issues under `trials:worlds:draft-<id>-<version>`, where it
disappears after 30 days. Every version has another ID, so neither a cache nor a save of the last one gets in the way. Its new pictures go into
the bucket under `trials/<id>/`, which a rule of the bucket empties after 30 days too ([self-hosting](../../../docs/self-hosting.md#1-resources)).

In the game, Web shows a room or a world in a frame with `sandbox="allow-scripts"` and runs the code itself. Both sides check who sent a message:

| Message | From | Meaning |
| --- | --- | --- |
| `{ type: 'anify.draft.run', id, code }` | Web | Run this code after those before it |
| `{ type: 'anify.draft.photos', id, files }` | Web | Add these photos of the player to the world: at most 10 as `Blob`, each at most 30 MB and 64 megapixels |
| `{ type: 'anify.draft.ready', version, issues, trial }` | The page | It has read the draft, at first and after another page changed it |
| `{ type: 'anify.draft.result', id, value, error, logs, ms, issues, pictures, trial }` | The page | What `run` answers. If another page changed the draft meanwhile, `error` says that nothing was kept |
| `{ type: 'anify.draft.added', id, paths or error, issues, trial }` | The page | All photos were made smaller and saved under `paths`, or none, and `error` is `too_many`, `too_large`, `unreadable`, `full` (60 pictures in the world) or `not_saved` |

The code of an AI can send the answers as well, so Web trusts nothing in them. `trial` says whether the draft can be tried out now: a room once it is saved, a world
while it has no issues. Here `issues` name a missing `preview.jpg` but no missing author, whom the player names when submitting.

## Characters

A character runs no code, so its draft has no key in any address and no page of its own, needs no isolated origin and does not exist for the tools of the
MCP. Web reads and saves it at `/api/drafts/<id>/character` with the sign-in of its owner, and offers its AI the two tools that the guide names:
`edit_card` and `draw_portrait`. `GET` answers `{ version, character, portrait, model, issues, trial }`, where `model` is the size of the 3D model in bytes, or null. `PUT` takes a form with `version`, the whole
`character` as JSON, and the files `portrait` and `model`: a file replaces the last one, an empty text deletes it, and without the field it stays. Everything is stored or nothing:

- 400 `character`: something breaks the [format](../../../packages/module-contract/src/character.ts) of a draft, such as an age below 18 or a text that is too long. `issues` begin with the field. What is only missing is saved and named in the `issues` of the answer.
- 409 `stale`: another page saved since this version was read. 413 `too_large`: the form is too large. 429 `busy`: an account saves at most 60 times in a minute.

The portrait is checked but not decoded: one whole WebP that can be transparent, at most 1536 pixels wide and high and 1,000,000 bytes. Saving drops what a camera or a service wrote beside the picture, such as a place or a
prompt, and a pull request that still holds any of it is refused. The page that draws the portrait looks whether the corners are empty.

The 3D model is optional: glTF 2.0 binary with one person in metres, Y up, feet at the origin, facing +Z, everything inside the file, at most 8 MB and 100,000 triangles. An animation named `Idle` is what plays.
The [check](../../../packages/module-contract/src/check-character-model.ts) reads its JSON, the sizes and whether all data lies inside the file, but unpacks no mesh. Only the owner gets the model of a draft, at `/api/drafts/<id>/model.glb`; a trial makes it public with the rest.

A character can be tried out as soon as nothing is missing but the portrait, its areas and the author. `/character/<id>/trial` stores this version under
`trials:characters:draft-<id>-<version>` for 30 days, with a new ID for every version, and names it. It asks for no sign-in: whoever has the ID can talk to the character and so notices what its
persona does, but can neither read the draft itself nor change it.

`adult` in a character opens it for R18; without it, the character is closed. Only the player switches it, so `edit_card` refuses the field. The panel that submits and the pull request
both say whether it is on, because the review allows it only when the portrait and the age both look like an adult.

`characters:<id>` in KV holds the character with its persona, which the chat reads. Engine lists all of them without the persona at `/api/v1/characters`.

## Places

Every room stands in a town, in the wilderness or in an apartment, which [place.ts](../../../packages/module-contract/src/place.ts) lists: `{ type: 'town' }`, `{ type: 'wild' }` or
`{ type: 'apartment', building: 'first', unit: 1301 }`. The player chooses it, never the AI. So a draft keeps it in D1 and not in the room that `run` changes, and `submit` writes it into `room.json`.

| Request | For |
| --- | --- |
| `POST /api/drafts` with `{ kind: 'room', place }` | Begin a room there. 400 `place` if it has another form |
| `PUT /api/drafts/<id>/place` with the place itself | Choose again, at any time |
| `GET /api/drafts/apartments` | `{ taken: [{ building, unit, room }] }`. `room` is the ID of the room in it if that belongs to the player who asks, otherwise null |
| `place` of the tools `open` and `submit` | The same over the MCP: where a new room stands, and where it moves |

No two rooms have the same apartment. A draft takes none. Submitting does, in one statement before the pull request is opened, and answers 409 `unit_taken` when another room was faster, or 400 `place` when a
draft from before has none. The table `module_apartments` keeps an apartment for as long as an open pull request offers the room there or players get it there, also for rooms that did not come from Studio. It is free again when the
pull request is closed without a merge, when the room is submitted with another place, or when the room is taken out of `dev`. `ModulePublisher` compares the table with both after every push and every ten minutes.
[check-modules.ts](../../../scripts/check-modules.ts) refuses a pull request after which two rooms would share one.

## Submitted modules

`submit` puts the files of a draft into `rooms/<id>/`, `worlds/<id>/` or `characters/<id>/` of this repository, in one commit on the branch `module/rooms/<id>`,
`module/worlds/<id>` or `module/characters/<id>`, and opens a pull request to `dev`. **Submit to repository** in the editor does the same with a world of the editor, and only its
owner can. A player in the game agrees to publish what the panel shows, so Web sends the `version` it showed with the submission, and Studio answers 409 `stale` when the
draft has gone on since. A room names its version in `room.json`, a world in the answer of its trial and a character with its card. In the list of drafts, `changed` says that a
draft went on after its last submission. Submitting again renews both, and removes the pictures that a world no longer uses. When the pull request is merged or closed, Studio
removes the branch and notes at the draft whether it is live or was declined. An account has at most three open pull requests, submits one thing at a time and at most ten in an hour.
[modules.yml](../../../.github/workflows/modules.yml) checks every pull request that touches `rooms/`, `worlds/` or `characters/`.

After each push to `dev`, the one `ModulePublisher` object compares `rooms/`, `worlds/` and `characters/` on `dev` with the entries `rooms:*`,
`worlds:*:published` and `characters:*` in KV. It checks and publishes what is new or changed and deletes what is gone. It looks again
every ten minutes, because GitHub does not repeat a lost message. So a merged module reaches players within minutes, without a release, and
**reverting the merge takes it down**: also its files, unless another module or a trial uses the same. Files of older versions stay as long as the module is up, so to make a picture
disappear at once, revert the merge first and then submit the module again without it. A module that only
[`publish-module.ts`](../../engine/scripts/publish-module.ts) published is deleted too. The world of
`HOME_WORLD_ID` is never deleted: its absence from `worlds/` is only logged as an error. What somebody tries out has its entries under `trials:` and is left alone.
A module that fails the check keeps its last version and gets a failed status at the commit. The check is that of the deployed Studio: a module
that needs a newer one is published with the first push to `dev` after the release.

⚠ Before you set up the App in a deployment that has published worlds already, merge them into `worlds/`. The first push to `dev` deletes all others.

Without the App everything but submitting works: `submit` names the files to download, and the editor names the command that publishes a world. A fork receives the modules of its own Studio.

1. **Protect the branches first**, because the App may write to the whole repository. Under Settings → Rules, add a ruleset for `dev` and
   `preview` with Restrict updates, Restrict deletions and Block force pushes. Put the maintainers on its bypass list, and never the App.
   Requiring a pull request is not enough, because the App could merge its own. Do not require Verify for pull requests: it does not run for one that changes only `rooms/`, `worlds/` and `characters/`, which would wait for it forever.
2. Create a GitHub App with these repository permissions, each read and write: Contents, Pull requests, Commit statuses. Set the webhook
   to `https://<STUDIO_HOST>/github` with a random secret, and subscribe to the events Push and Pull request. Install it in this
   repository only.
3. Set the secrets in `apps/studio`. Web Crypto reads only PKCS #8, so convert the key that GitHub gives:

   ```sh
   wrangler secret put GITHUB_APP_ID --env preview
   openssl pkcs8 -topk8 -nocrypt -in downloaded.pem | wrangler secret put GITHUB_APP_KEY --env preview
   wrangler secret put GITHUB_WEBHOOK_SECRET --env preview
   ```

The deployment sets `MODULES_REPO` to the repository it runs in.
