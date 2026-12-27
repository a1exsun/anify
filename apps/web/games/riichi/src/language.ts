export type Language = "zh" | "en";
let current: Language = "zh";

/** Set once before a match. The flat page has only Chinese text and never calls this. */
export function setLanguage(language: Language) { current = language; }

export const say = <T>(zh: T, en: T) => (current === "en" ? en : zh);
