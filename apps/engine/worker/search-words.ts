const SEGMENTER = new Intl.Segmenter('zh', { granularity: 'word' });
const LETTER = /^\p{Script=Han}$/u;

/**
 * The words of a query, for texts in lower case. Chinese has no spaces, so the platform finds its words.
 * One Chinese character such as 的 or 我 is in nearly every text, so characters in a row count as pairs, 怕黑 for example.
 * One between longer words stays in `letters`, which may only order what the words found. One that stands alone is a word.
 */
export function searchWords(query: string): { words: string[]; letters: string[] } {
  const words: string[] = [];
  const letters: string[] = [];
  const tokens = query.toLowerCase().split(/\s+/u).filter(Boolean);
  for (const token of tokens) {
    if (LETTER.test(token)) {
      words.push(token);
      continue;
    }
    let before = '';
    for (const { segment, isWordLike } of SEGMENTER.segment(token)) {
      const letter = LETTER.test(segment) ? segment : '';
      if (letter) letters.push(letter);
      if (before && letter) words.push(before + letter);
      else if (isWordLike && !letter) words.push(segment);
      before = letter;
    }
  }
  if (words.length) return { words, letters };
  // Only characters between signs, such as 剑？, or only signs.
  return { words: letters.length ? letters : tokens, letters: [] };
}

export function countIn(text: string, terms: string[]): number {
  return terms.filter((term) => text.includes(term)).length;
}
