export type Language = "zh" | "en";
let current: Language = "zh";

/** Set once, when the host starts the game. */
export function setLanguage(language: Language) { current = language; }

export const say = <T>(zh: T, en: T) => (current === "en" ? en : zh);
