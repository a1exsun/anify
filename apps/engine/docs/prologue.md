# Prologue

A world may have a prologue: the fixed first adventure of every new save in it. It is content of the world, `world.prologue`, and no code or prompt knows its story. [Lantern Bay](../../../worlds/lantern-bay/world.json) has a complete one, and [the contract](../../../packages/module-contract/src/world.ts) describes every field.

- `originAreaId`: a town that connects only to the area of the prologue.
- `areaId`: the adventure area that hosts it.
- `pictures`: pictures with a sentence each, which Web shows before the first scene.
- `opening`: the first scene as `narrative` with exactly three `choices`.
- `guide`: background, people and secrets for the GM.
- `steps`: what happens, one step in each turn of the player. Each has a `story` for the GM, an optional `hint` that ends the narration word for word, and optional `effects`.

A browser receives only `pictures`. The GM receives the rest.

## Start and opening

A new save starts in the origin town. In reality Web starts the prologue when the player opens the painting (`POST /api/v1/player/prologue`), and a native client by calling `anify_start_adventure`. In a companion adventure Engine starts it on entry, in the same transaction. Engine commits the opening itself: the phase is `active`, its choices are stored, and it is the first `turn_log` entry. The GM never generates or commits it; its first Shell run resumes the session to bind its thread and presents the committed text.

A GM run that opens an adventure never plays the player's first turn. The run that commits an opening or starts the prologue gets `awaiting_player` in that result, and Engine refuses its later `roll_check` or commit with `GM_AWAIT_PLAYER`. Committing the same opening again, even reworded, returns the first result. The check uses the receipts of the run's operation id, so the next run plays normally. A native client sends no trusted run id; Engine recognizes the opening only while the client keeps using its `operation_id`.

The run that attaches the prologue to its Web thread is different. It normally only presents the opening, but if that run failed before attaching, the run with the player's first action attaches the thread instead. Engine cannot tell the two apart, so it never refuses the roll: `awaiting_player` is only a hint there, and a commit without a check is answered with `GM_AWAIT_PLAYER`, which asks for a reply unless the player has acted.

## Steps

`adventure.prologueStep` counts the finished steps. It is 0 at the opening and `null` in any other adventure. Only a committed turn raises it, by one, in the same transaction as the effects. A repeated commit returns its first result, so retries, reconnects and new conversations neither skip nor repeat a step.

`roll_check` returns the step of this turn as `prologueStep: { step, of, story, hint?, effects }`. The GM writes the narration and three choices, and Engine adds the effects to the commit:

| Effect | What Engine does |
| --- | --- |
| `items`, `gold`, `flags` | Grants them. |
| `quest` | Offers it. The player accepts it. |
| `picture` | The turn needs an illustration first: the GM calls `anify_generate_adventure_image` with the checked `operation_id`, and the task is complete at once with this picture. |
| `memory` | Unlocks the video or album memory. When the player generates it, the task gives this file after three seconds. The projection shows the unlocks as `mediaUnlocked`. |
| `battle` | Starts the battle. The choices are empty whatever the GM wrote. |
| `end` | Completes the adventure in the unlocked town beside the area that is not the origin. The choices are empty. |

A check in the prologue is never a combat check. A commit in which the GM adds `items`, `gold`, `questOffers`, `battle` or `adventureEnd` is refused with `GM_PROLOGUE_EFFECTS` and leaves the pending turn intact; `next_step` is the same commit without them and the instruction `engine.protocol.028`. Flags and relationship changes of the GM are allowed.

The prologue never renders. Fixed files keep the path that the world wrote, for example `/worlds/lantern-bay/lantern.svg`. Engine looks in the bucket for paths under `/r2/`; Web serves the others.

If the world is published again with fewer steps, a save beyond them plays the last step, which always ends the prologue. If the world no longer has a prologue, the adventure goes on under the ordinary rules.

## Guide

The `guide` is long, so it is not sent with every turn. Engine sends it as `prologueGuide` where a conversation can begin or take over:

- `anify_start_adventure`, both new and resume. A new or restored conversation has to call it.
- An unfinished turn from `anify_begin_operation`, `anify_pending_turn_get` or a recovered `roll_check`, because another conversation may have started that turn.

A GM that lost the guide, for example when its conversation was shortened, resumes the adventure again and gets it. The method for the GM is the prompt `prologue` (`skills/anify-prologue/SKILL.md`), to which `gm-adventure` sends every prologue. It contains no story.

## Replay

Return Scrolls and deaths use the ordinary rules and land in the origin town. Starting an adventure from there always restarts the prologue with the same opening, and the origin cannot start any other area. A quest that the save already has is not offered again, and the hint of its step is left out because it asks to accept it. The other effects happen again.
