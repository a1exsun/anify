/** The ID of a world that is still being built begins with it. Studio publishes every change of it under an ID of its own, for its link only. */
export const TRIAL = 'draft-';

export const isDraftWorld = (worldId: string): boolean => worldId.startsWith(TRIAL);
