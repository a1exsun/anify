import type { Character } from "@anify/module-contract";

/**
 * The ID under which the chat service knows a person of a world, who has none there without a persona.
 * shortcut: worlds still name a plugin, until their field is characterId.
 */
export const chatCharacterId = (character: Character | undefined) => character?.codexPluginId?.replace(/^anify-/u, "");
