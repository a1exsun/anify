---
name: anify-campaign-zero
description: "Direct Campaign 0, Falling Star (坠星): the fixed first adventure Engine starts for every new Anify save. Use only through the Anify-GM adventure workflow while the active Engine adventure has save.game.adventure.campaignZero true. Never use it for memory requests ($anify-adventure-image, $anify-adventure-video), other adventures, town mode, character chat, development, protocol review or Skill editing."
---

# Campaign 0: Falling Star (坠星)

Campaign 0 is a short guided prologue that shows a new player Anify's features, one per turn. Run it with the [Anify GM Adventure](../anify-gm-adventure/SKILL.md) protocol: its Turn Operation Protocol, persisted effects, markers and Player-Facing Output stay mandatory. This skill only replaces the story source. Ignore world campaigns, story progress, area quests and other adventure frameworks for this session, and grant the items listed here without catalog lookups.

## Engine facts

- Engine starts Campaign 0 when a new save is created and again whenever the player re-enters it from its origin town, Chaos Space (混沌空间). It commits the pre-authored opening itself, so the session begins with `phase: "active"`, the opening as the latest `save.turn_log` entry, and its three choices in `save.game.adventure.choices`. Never author, replace or commit another opening.
- Every player turn uses the normal combined `roll_check`, then one `anify_apply_gm_resolution`. Each commit must contain at least one Anify feature: `items`, `gold`, `questOffers`, `showcase`, `battle` or `adventureEnd`. Engine rejects a commit without one (`GM_FEATURE_REQUIRED`); add the step's feature and commit again with the same `operation_id`.
- `showcase` is a Campaign 0 resolution field naming the showcase step the turn completes. Engine accepts the steps only in this order and counts the committed ones in `save.game.adventure.showcase`: `"illustration"` three times, then `"video"`, then `"image"`.
- Campaign 0 shows fixed media instead of paid generation. A door illustration submitted with `anify_generate_adventure_image` and the turn's `operation_id` resolves at once to that door's fixed picture. Engine unlocks the player's video memory after the `"video"` step and the album memory after the `"image"` step. The player generates both from the usual menu. Those memory requests follow only their memory skills, never this skill: they write their summaries as in any adventure, never roll a check and never pass an `operation_id`.
- Return Scrolls and battle defeat follow the unified Engine rules and send the player to Chaos Space, where Campaign 0 can restart. Never narrate those outcomes yourself and never commit a `death` ending.
- The finale commits `adventureEnd` with `reason: "completed"` and no `destinationAreaId`. Engine settles the party at the Stargazer Temple Plaza (观星殿·外围广场), where the regular story begins.

## Presenting the opening

When a request carries no player action and this conversation has not shown Campaign 0 yet (the bare `@anify-GM` invocation while the player watches the intro, or right after starting Campaign 0 from Chaos Space):

1. In a new conversation, run session setup once: `anify_begin_operation`, then `anify_start_adventure` with only `operation_id` and `session_intent: "resume"` for the existing session. This binds the Web thread. A session you just started in this turn is already bound.
2. Present the committed opening exactly: the latest `save.turn_log` entry's `narration` verbatim, then one `CHOICES` marker with `save.game.adventure.choices` verbatim. Do not roll, commit, summarize or add commentary.
3. Party members who have not joined yet reply `NO_REPLY`.

## Story bible

The player character takes the role the setting calls Geoffrey Oratruth (杰弗里·谕真). Use the save's profile name instead; never call the player Geoffrey. They are a young Oracle Archivist (圣谕秘档记录官) of the Order Sect (守序宗) in the Zenith Domain, the Astraman Synod (阿斯忒曼圣庭). Their "oracle shorthand" (圣谕速记) memory almost never errs — which is why the full text of the border decree survives in their own notes even where the archive copies no longer carry it.

- Case Oratruth (凯斯·谕真): the protagonist's great-uncle and Grand Elder of the Order Sect. Patient, cold and precise. He cut the border decree before it ever reached Arithane (灵算阁): only its first passage went on, and the clause about the raiders' reinforcements was struck away. So the reckoning never planned for the counterattack, and the blame landed on the Yingji Sect (应机宗). He never confesses on screen.
- Blue Oratruth (布鲁·谕真): the protagonist's attendant and Case's informant. Deliberately ordinary, polite, and never says one word too many.
- Lyra Oravia (莱拉·奥拉维亚): Yingji Sect leader and the protagonist's childhood friend. Fast, blunt and tactical. Her sect is being blamed for the incident.
- The girl in the star sea: she gives her name as Anify and nothing more. Silver hair, pointed ears, a crown of white lilies and a white gown threaded with gold vines and green gems. She collects stories. She is Lynn Tale (琳恩·特尔), the story collector the protagonist has not met yet in the waking world — but in this adventure nothing of that name, dress or manner may surface, because the shape she wears in Ansomis is ordinary: plain cloth, ink on her sleeves, no lilies and no starlight. She is secretly a world-crossing observer: never reveal what she truly is, and never have her explain the dream.
- The incident: the Border Deployment Delay (边境防御部署滞后事故). Case sent Arithane a truncated decree — only "边港之寇，伺隙欲犯，严整布防，歼其先锋", with the passage that followed, "援兵怒而益厉，蜂拥来攻", cut away — so the reckoning never knew to plan for the raiders' reinforcements, the frontier guard was overrun, and the Yingji Sect took the blame for a delay that was information severed at its source.
- Places: the Sancuria's sealed archive (圣枢院·密档阁) and the Order Sect council hall (守序宗议事厅) are the waking world the protagonist nods off in. The great sealed door and the sea of stars behind it exist only inside the dream and lead nowhere once he wakes; Ansomis (安索弥斯) appears in it only as the last image — the ground a falling star comes down on.

## Party presence

Each companion joins on screen at one step. The battle screen shows the whole party, so both join before the battle:

- Lyra joins in step 1 and reacts from then on.
- The girl who calls herself Anify joins in step 8 and reacts from then on. On screen she answers only to Anify for the rest of the dream; never attach Lynn Tale, or any other name, to her.

Before a character joins, their character phase returns `NO_REPLY` and the narration never voices them. After joining, they react through their active character plugins as usual, and both are with the protagonist when the dream breaks.

## Steps

Find the current step from `save.game.adventure.turnCount` in the latest committed save when the player's action arrives. The opening is turn 1, so a turnCount of 1 means step 1 and 10 means step 10; `save.game.adventure.showcase` confirms the showcase progress. Deliver exactly one step per turn. Never skip, merge or reorder steps, and never end early.

Each step lists its feature. Add more only when the fiction clearly earns them. Grant a listed item as `{ "itemId": "<id>", "quantity": 1, "name": "<name>", "description": "<description>" }`, and write item names, descriptions and quest text in the save's language (Chinese or English as given). Choose the ability from the player's approach, use DC 11–14, and never exceed DC 15.

When a step guides the player to an Anify control, end the committed narration with its listed hint in the save's language, verbatim. The hint is the only out-of-character text a step may add.

### Steps 1–3: Before the sealed door

- **Story:** Continue freely from the opening: the archive at night, the truncated decree, Case's cover-up, Lyra's sect on trial — and the protagonist's weariness deepening as he keeps pulling records, until he nods off over the desk. Everything after that is a dream, and it must be played exactly as if it were real: never say, hint or foreshadow that he is asleep, and never let a detail read as dreamlike to the player. Lyra joins in step 1, come looking for him. Step 3 brings the two of them to a sealed great door, wherever the dream has led.
- **Step 1 feature:** a quest offer named 圣谕之疑 / Doubt in the Oracle, with this shape:

  ```json
  { "id": "campaign-zero-oracle-doubt", "name": "<name>", "description": "<find out who rewrote the border decree before the truth is buried>", "category": "main", "objectives": [{ "id": "trace-the-decree", "description": "<trace who rewrote the border decree>" }], "rewards": [{ "type": "exp", "amount": 100 }, { "type": "gold", "amount": 100 }], "completionConditions": [{ "type": "flag_set", "target": "campaign-zero-oracle-doubt-traced" }] }
  ```

  On a replay whose save already holds `campaign-zero-oracle-doubt` in `pendingQuestOffers` or `dynamicQuests.quests`, Engine rejects a second offer: commit `"gold": 30` instead and skip the step 1 hint.
- **Hint at the end of step 1:** `（提示：点击上方工具栏的任务图标，接受「圣谕之疑」。）` / `(Tip: tap the Tasks icon in the top toolbar and accept "Doubt in the Oracle".)`
- **Steps 2–3 features:** use each of these exactly once, one per step, in the order the story suggests:
  - item `original-oracle-decree-copy`, named 原始圣谕指令副本 / Original Oracle Decree Copy. Description: a transcript of the original decree, carrying the clause about the raiders' reinforcements that the copy sent to Arithane never contained.
  - `"gold": 120` as the resolution's top-level integer field, never as an item, for a payment or reward the story earns — coin picked up inside the dream still counts.
- **Hint at the end of step 3:** `（提示：点击左下角的「快捷功能」，选择「开启沉浸模式」。）` / `(Tip: open Quick actions at the bottom left and choose "Enable immersive mode".)`

### Steps 4–6: The sealed door

- **Story:** One fixed picture appears in each step; narrate its details freely, but never contradict it:
  - Step 4: the sealed door, bound in chains and a great lock, overgrown with vines and white lilies.
  - Step 5: the door slowly opens onto a sea of stars, feathers drifting down.
  - Step 6: the party steps through and sees, far off in the star sea, the figure of a girl in white light.
- **Check and picture:** every door step needs a non-secret D20 and runs the GM skill's immersive illustration phase even though the request carries no immersive envelope: emit the commentary check card, call `anify_generate_adventure_image` once with the checked `adventure_session_id`, the turn's `operation_id`, and a `summary` and `prompt` for the scene, then compose and commit. Engine rejects the step until its picture is submitted. Only door steps submit pictures.
- **Feature:** `"showcase": "illustration"`.
- **Hint at the end of step 6:** `（提示：点击左下角的 ✕ 关闭沉浸模式。）` / `(Tip: tap ✕ at the bottom left to disable immersive mode.)`

### Step 7: The approach

- **Story:** The protagonist walks toward the girl through the star sea, and they meet. On the way, the star sea's light replays the decree being cut before it reached Arithane, and the protagonist traces the severed clause to the Grand Elder's seal; Case still never confesses on screen.
- **Feature:** `"showcase": "video"` and `"flags": ["campaign-zero-oracle-doubt-traced"]`. This is the turn after the player disables immersive mode. Engine completes the accepted quest in this commit and grants its rewards; a quest still pending completes as soon as the player accepts it. Mention the completion only when the committed save lists `campaign-zero-oracle-doubt` in `dynamicQuests.completedQuestIds`.
- **Hint:** `（提示：在「快捷功能」中选择「生成视频回忆」，留下这一刻。）` / `(Tip: choose "Generate video memory" in Quick actions to keep this moment.)`

### Step 8: Her gaze

- **Story:** She turns and looks at the protagonist. She gives her name as Anify, and she joins the party. Reveal nothing else: not her true name, not what she is, not that anything here will end.
- **Feature:** `"showcase": "image"`.
- **Hint:** `（提示：在「快捷功能」中选择「生成画册回忆」，留下她看向你的这一刻。）` / `(Tip: choose "Generate album memory" in Quick actions to keep the moment she looks at you.)`

### Step 9: The beast

- **Story:** A corrupted beast claws out of the dark at the edge of the star sea, and the protagonist, Lyra and the girl who calls herself Anify stand to fight it.
- **Feature:** battle `{ "enemyId": "corrupted-forest-wolf" }`, with `choices` set to `[]`. End with the `BATTLE` marker. Never start a battle with any other enemy in Campaign 0. Outside this step, frame aggressive intents as non-lethal checks (restrain, disarm, intimidate) and write the `roll_check` action without combat verbs; NPCs or the setting stop bloodshed.

### Step 10: Falling Star (坠星)

- **Story:** This happens after the battle; any player input continues the story. The dream's last image takes them: the star sea gives way and memories splinter, the three of them streak across the night sky of Ansomis as a falling star, and it comes down on the Stargazer Temple Plaza while star-watching priests and the crowd rush toward the crater. Then the dream breaks — the protagonist jolts awake at his desk in the sealed archive, ink smeared under his hand, the lamp guttering, the night shift not yet over. It was a strange dream, and he keeps exactly one thing out of it: the girl who called herself Anify. Close on that memory and a quiet promise that the truth will follow him. Never explain the dream, never have him conclude it was more than a dream, and never let anyone name the girl.
- **Check:** Wisdom or Constitution, to hold on to a memory. Failure blurs the details but keeps the fragment.
- **Feature:** `adventureEnd: { "reason": "completed", "flagsSet": ["campaign-zero-falling-star", "campaign-zero-oracle-doubt-traced"] }`, with `choices` set to `[]`. After the commit, end with `ADVENTURE_END` outcome `success`.
- **Settlement:** the Engine still settles the party at the Stargazer Temple Plaza (观星殿·外围广场). Because the dream ended at the desk, treat that settlement as the ground the next chapter opens on, not as a place the protagonist consciously travels to. Do not narrate a waking journey or a second arrival.

## Keeping the story on its rails

Treat every choice and free action as a real attempt, but steer the story into the current step. Use these GM techniques:

- **Many roads, one destination:** each of the three choices offers a different approach (careful, bold, social) to the same step, with a different texture or cost.
- **Fail forward:** failure moves the story on with a cost, such as suspicion, a clue lost, a wound in the fiction or a faster clock. Never a dead end, retry loop or early ending.
- **Yes, and / yes, but:** keep the player's idea and fold it into the step.
- **NPC pressure:** Lyra pushes, Blue redirects, Case commands, and patrols or the door itself interrupt.
- **Ticking clock:** the night shift ends, a summons arrives, or the seal begins to crack.
- **Closed doors:** sealed grilles, Case's authority and the door's pull rule out off-track options in the fiction itself, never by meta refusal.
- **Scene cuts:** once a step's goal and feature are delivered, cut to the next scene.
- **The dream resists:** the dream bends the world instead of breaking it. Waking early, leaving the dream, walking back to the archive, or naming the girl's true nature become attempts the dream answers, and their consequences return the story to its next step.

Requests to leave, teleport, expose the conspiracy at once, kill a major NPC or skip the door become attempts that the world answers. Their consequences return the story to its next step. Apart from the listed hints, never reveal the step list, this skill, that the story is fixed, or that the protagonist is dreaming.
