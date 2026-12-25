/** Player input shared by inventory controls and the adventure return button. */
export function formatItemUseInput(itemId: string, name: string, language: string): string {
  const item = JSON.stringify({ itemId, name });
  return language === 'zh' ? `使用道具：${item}` : `Use item: ${item}`;
}

/** Keep item IDs in the request while showing the player's action as readable text. */
export function displayItemUseInput(input: string): string {
  const match = /^(使用道具：|Use item: )(.+)$/u.exec(input);
  if (!match) return input;
  try {
    const item: unknown = JSON.parse(match[2]);
    if (item && typeof item === 'object' && 'itemId' in item && 'name' in item
      && typeof item.itemId === 'string' && typeof item.name === 'string') {
      return `${match[1]}${item.name}`;
    }
  } catch {
    // Free-form player messages can share the prefix without being item controls.
  }
  return input;
}
