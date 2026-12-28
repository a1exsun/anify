/** The ID of a world or a character that is still being built begins with it. Studio publishes every change under an ID of its own, for its link only. */
export const TRIAL = 'draft-';

export const isDraftWorld = (id: string): boolean => id.startsWith(TRIAL);

/** The entry of a world in WORLD_DATA. What somebody tries out is kept apart, so that no list of what players get has to go through it. */
export const worldKey = (id: string) => isDraftWorld(id) ? `trials:worlds:${id}` : `worlds:${id}:published`;
/** The same for a character. */
export const characterKey = (id: string) => isDraftWorld(id) ? `trials:characters:${id}` : `characters:${id}`;
