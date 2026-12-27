# Rooms

The AI of a user builds a room live on the user's phone. The room is only data: `room.json`, `room.glb` and `preview.jpg`, in the
format of `packages/module-contract`. The code that the AI writes runs on that phone and nowhere else.

| Address of Studio | For |
| --- | --- |
| `POST /mcp` | The tools `open`, `run` and `submit`, with a Firebase token. Web offers them with its own sign-in under `/studio/mcp` |
| `/room/<draft>` | The page on the phone, the files of the draft and the WebSocket on which `run` sends its code |
| `POST /github` | The webhook of the repository of the modules |

A draft is one `RoomDraft` object. Its ID is the key: whoever has the link can look at the room, walk through it and be the phone.
Only its owner can call `run` and `submit`. An account has at most 20 drafts, a draft at most 200 runs, and one that nobody changes
for 30 days is deleted. Never write the link into a log or a pull request.

## The repository of the modules

`submit` opens a pull request in a public repository that holds nothing but content. When somebody merges it, the one `RoomPublisher`
object compares `rooms/` on `main` with the entries `rooms:*` in KV. It checks and publishes what is new or changed and deletes what is
gone, so **reverting the merge takes a room down**. It also deletes a room that only
[`publish-room.ts`](../../engine/scripts/publish-room.ts) published. A room that fails the check keeps its last version and gets a
failed status at the commit.

Without this setup everything but `submit` works, and `submit` names the files to download.

1. Create the repository with a branch `main`, put the licence CC BY 4.0 into it, and copy [modules-check.yml](modules-check.yml) to
   `.github/workflows/check.yml`. Require that check and a review for `main`. The check reads the framework from the repository
   `anify` of the same owner.
2. Create a GitHub App with the repository permissions Contents, Pull requests and Commit statuses, each read and write. Set the webhook to
   `https://<STUDIO_HOST>/github` with a random secret, and subscribe to Push. Install it in this repository only.
3. Set the variable `MODULES_REPO` to `<owner>/<name>`, and deploy Studio.
4. Set the secrets in `apps/studio`. Web Crypto reads only PKCS #8, so convert the key that GitHub gives:

   ```sh
   wrangler secret put GITHUB_APP_ID --env preview
   openssl pkcs8 -topk8 -nocrypt -in downloaded.pem | wrangler secret put GITHUB_APP_KEY --env preview
   wrangler secret put GITHUB_WEBHOOK_SECRET --env preview
   ```
