# Rooms and worlds

The AI of a user builds a room live on the user's phone. The room is only data: `room.json`, `room.glb` and `preview.jpg`, in the
format of `packages/module-contract`. The code that the AI writes runs on that phone and nowhere else. Worlds are written in the editor of Studio.

| Address of Studio | For |
| --- | --- |
| `POST /mcp` | The tools `open`, `run` and `submit`, with a Firebase token. Web offers them with its own sign-in under `/studio/mcp` |
| `/room/<draft>` | The page on the phone, the files of the draft and the WebSocket on which `run` sends its code |
| `POST /github` | The webhook of the GitHub App |

A draft is one `ModuleDraft` object. Its ID is the key: whoever has the link can look at the room, walk through it and be the phone.
Only its owner can call `run` and `submit`. An account has at most 20 drafts, a draft at most 200 runs, and one that nobody changes
for 30 days is deleted. Never write the link into a log or a pull request.

## Submitted modules

`submit` puts the files of a room into `rooms/<id>/` of this repository, in one commit on the branch `module/rooms/<id>`, and opens a pull
request to `dev`. **Submit to repository** in the editor does the same with a world, `worlds/<id>/` and `module/worlds/<id>`, and only its owner
can. Submitting again renews both, and removes the pictures that a world no longer uses. When the pull request is merged or closed, Studio
removes the branch. An account has at most three open pull requests.
[modules.yml](../../../.github/workflows/modules.yml) checks every pull request that touches `rooms/` or `worlds/`.

After each push to `dev`, the one `ModulePublisher` object compares `rooms/` and `worlds/` on `dev` with the entries `rooms:*` and
`worlds:*:published` in KV. It checks and publishes what is new or changed and deletes what is gone. So a merged module reaches players within
minutes, without a release, and **reverting the merge takes it down**. A module that only
[`publish-module.ts`](../../engine/scripts/publish-module.ts) published is deleted too. Two kinds of worlds are never deleted: that of
`HOME_WORLD_ID`, whose absence from `worlds/` is only logged as an error, and those whose ID starts with `draft-`, which somebody tries out.
A module that fails the check keeps its last version and gets a failed status at the commit. The check is that of the deployed Studio: a module
that needs a newer one is published with the first push to `dev` after the release.

⚠ Before you set up the App in a deployment that has published worlds already, merge them into `worlds/`. The first push to `dev` deletes all others.

Without the App everything but submitting works: `submit` names the files to download, and the editor names the command that publishes a world. A fork receives the modules of its own Studio.

1. **Protect the branches first**, because the App may write to the whole repository. Under Settings → Rules, add a ruleset for `dev` and
   `preview` with Restrict updates, Restrict deletions and Block force pushes. Put the maintainers on its bypass list, and never the App.
   Requiring a pull request is not enough, because the App could merge its own. Do not require Verify for pull requests: it does not run for one that changes only `rooms/` and `worlds/`, which would wait for it forever.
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
