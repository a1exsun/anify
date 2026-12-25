# Campaign 0

Campaign 0 is the fixed first adventure of every new save. Studio configures it on the world as `world.campaignZero`:

- `originAreaId`: a town that only connects to the Campaign 0 area (Chaos Space).
- `areaId`: the adventure area that hosts Campaign 0.
- `opening`: the pre-authored first scene, as `narrative` plus exactly three `choices`, localized like other world text.

When the world defines Campaign 0, a new save starts in the origin town and Engine immediately starts Campaign 0 in the same transaction. Web and MCP initialization share this path. The session is marked `adventure.campaignZero`, and Engine commits the opening itself: the phase is `active`, the opening's three choices are stored, and the opening is the first `turn_log` entry. The GM never generates or commits this opening; its first Shell run resumes the session to bind its thread and presents the committed text.

Return Scrolls and deaths use the unified rules and land in the origin town. Starting an adventure from that town always restarts Campaign 0 with the same committed opening, and the origin cannot start any other area. Completed adventures never settle in the origin, so Campaign 0 completion lands in the area's regular adjacent town.

Campaign 0 has ten steps, one per player turn, and Engine keeps the story on them. `src/app/adventure/campaign-zero-showcase.ts` holds the only step table in Engine: what happens in each step and what its commit must contain.

| Step | Required in the commit |
| --- | --- |
| 1–3 | At least one Anify feature: `items`, `gold`, `questOffers`, `showcase`, `battle` or `adventureEnd`. Flags and relationship changes do not count. |
| 4–8 | The next `showcase` step, without `battle` or `adventureEnd`. |
| 9 | `battle`. |
| 10 | `adventureEnd`. |

Engine derives the step from the save. Turns 1–3 follow `adventure.turnCount`; after that `adventure.showcase` counts the progress, so a save that wandered off resumes at its first missing step. Once the showcase is complete, an empty `adventure.choices` means the battle was fought, because only a battle clears the choices of a running adventure.

`roll_check` returns the current step as `campaignZeroStep` so the GM can write the right scene at once. A commit that does not deliver it is rejected as `GM_FEATURE_REQUIRED` and leaves the pending turn intact. The message names the step, its story and the required content, and `next_step` is the same commit plus the Studio-editable `engine.protocol.028` instruction, so the GM corrects it with the same `operation_id` and check. From step 4 on, a player action worded as combat does not force a battle.

Step 1 offers the Campaign 0 quest; step 7, the turn after the player disables immersive mode, commits the flag that completes it, and the finale commits it again so a missed step 7 cannot leave the quest unfinishable. Engine rejects a quest offer whose ID already exists, so a replay of Campaign 0 grants gold in step 1 instead of offering the quest again.

The story, party timing, pacing and per-step features live in the Studio-managed `campaign-zero` skill (`skills/anify-campaign-zero/SKILL.md`). `gm-adventure` routes Campaign 0 sessions to it. Both documents and `engine.protocol.028` are required prompt slots.

## Showcase

Campaign 0 guides the player through immersive illustrations, the video memory and the album memory with fixed media instead of paid generation. The GM commits each step as `resolution.showcase`; Engine accepts only `illustration` three times, then `video`, then `image`, and counts the committed steps in `adventure.showcase`.

- **Door illustrations:** each door turn submits `anify_generate_adventure_image` with its checked `operation_id`, as an immersive turn does. Engine completes the task at once with `intro/immersive-1.png`, `-2` or `-3` from the public R2 bucket, matching the next step, and rejects the `illustration` commit until that turn's task exists. Web never sends the immersive envelope in Campaign 0, so only these door turns submit illustrations, and its normal immersive view shows them.
- **Memories:** the `video` and `image` steps unlock the video and album memory. The player generates them through the regular memory skills, so the GM writes their summaries. Engine completes the tasks with `intro/gen-1.mp4` and `intro/gen-1.png` after three seconds and rejects them while locked. The player projection exposes the unlocks as `mediaUnlocked`, so Web disables the locked controls; other adventures never lock memories.

Fixed tasks never reach the render service, and their links point to the `/r2/` gateway, which answers byte ranges so browsers can stream the video.

## Release order

1. Deploy Studio with the Campaign 0 world fields, then author and publish the origin town, the Campaign 0 area and `world.campaignZero`.
2. Publish the prompts through the Studio prompt registry:
   - add `campaign-zero` (category `gm`) from `prompts/updates/campaign-zero.md`;
   - add `engine.protocol.028` (category `engine`) from `prompts/updates/engine.protocol.028.md`;
   - merge the **Campaign 0** section and the setup step 6 sentence from `prompts/updates/gm-adventure.md` into the live `gm-adventure` draft.

   Do not bootstrap or overwrite the live registry from the seed bundle.
3. Deploy Engine. The contract version changed, so local development requires the matching Preview Engine.
4. Deploy Web.
