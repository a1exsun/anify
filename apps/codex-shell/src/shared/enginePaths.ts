// Both are under the address of Engine, but Engine does not serve them: the Worker answers them through its binding.
export const PROMPTS_PATH = "/api/v1/prompts/latest";
/** Followed by the ID of a character. Answers 404 where nobody has it. */
export const PERSONAS_PATH = "/api/v1/personas/";
