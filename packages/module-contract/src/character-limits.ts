// What a character may hold, for the fields of Web and the tools of its AI. No Zod here, so that a page can load it at once.

/** How many characters each text may have at most. */
export const CHARACTER_LIMITS = { author: 80, name: 80, title: 80, description: 500, greeting: 500, persona: 6000 } as const;
/** Every character is an adult. */
export const MIN_AGE = 18;
export const MAX_PORTRAIT_BYTES = 1_000_000;
export const MAX_PORTRAIT_WIDTH = 1536;
export const MAX_PORTRAIT_HEIGHT = 1536;
