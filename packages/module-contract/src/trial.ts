/** The ID of a world or a character that is still being built begins with it. Studio publishes every change under an ID of its own, for its link only. */
export const TRIAL = 'draft-';

export const isDraftWorld = (id: string): boolean => id.startsWith(TRIAL);
