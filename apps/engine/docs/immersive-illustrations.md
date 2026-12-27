# Immersive adventure illustrations

The Web view sends a per-request `ANIFY_IMMERSIVE_TURN` envelope around a GM action. It does not persist the preference in the gameplay save. Entering the view alone does not create a turn or render. The prologue never sends the envelope; its steps with a picture submit fixed illustrations through the same tool (see `prologue.md`).

Order: `roll_check` → commentary check card (unless secret) → `anify_generate_adventure_image` with `operation_id` → compose and commit the next narrative → final narrative. Deterministic commands, read-only requests and one-time openings do not get a D20 check. Image submission returns a durable task receipt immediately. Rendering and the GM run proceed independently.

Engine validates the authenticated user, current adventure, pending check, revision and trusted Shell operation. Its task identity is adventure + operation, independent of prompt wording. The ordinary image-memory call omits `operation_id` and retains its content-based idempotency. Illustration metadata appears only in authenticated task history, not in the existing seven-field media receipt. Illustrations are excluded from memory cards and manual memory-generation busy state.

Web polls during an illustrated GM run and while illustration tasks are pending. A successful image-tool progress event also refreshes history immediately. Background selection uses the largest Engine turn number among completed illustrations, so out-of-order completion cannot replace a newer displayed scene. Pending/failed images leave the previous completed background in place. Leaving immersion restores the normal background; returning can reuse completed images without generation.

Shell transports completed assistant commentary as `message.commentary`, without treating it as the final answer or transcript. Web displays only valid check markers from that channel, never arbitrary progress prose or reasoning.
