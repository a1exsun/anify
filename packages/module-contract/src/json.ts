/** checkRoom and RoomGlb.cpp allow the same. The scene frees each level inside the one before, so a deep file ends its stack. */
export const MAX_DEPTH = 64;

/** What these bytes hold as JSON, or nothing when they are something else or nest more than MAX_DEPTH levels. */
export function readJson(bytes: Uint8Array): unknown {
  let [depth, quoted] = [0, false];
  for (let at = 0; at < bytes.length; at += 1) {
    const character = String.fromCharCode(bytes[at]!);
    if (character === '"') quoted = !quoted;
    else if (quoted) at += character === '\\' ? 1 : 0;
    else if ('[{'.includes(character)) depth += 1;
    else if (']}'.includes(character)) depth -= 1;
    if (depth > MAX_DEPTH) return undefined;
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return undefined;
  }
}
