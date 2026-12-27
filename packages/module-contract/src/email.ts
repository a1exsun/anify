// Which addresses may not stand in a public file. scripts/hygiene.ts reads this too, before anything is installed.
// The look-behind starts one search per word, or a large file without spaces would take minutes.
const email = /(?<![\w.+-])[\w.+-]+@(?:[\w-]+\.)+[a-z]{2,}\b/gi;
// Also the address of a Git remote, the committer of merges on GitHub and the name of a picture for sharp screens.
const placeholder = /^(git|noreply)@github\.com$|@\dx\.(png|jpg|webp)$|@((.+\.)?example\.(com|net|org)|.+\.(example|test|invalid|local|localhost)|users\.noreply\.github\.com)$/i;
/** Compressed bytes look like short addresses by chance, so a binary file must show a longer one. */
const emailInBinary = /(?<![\w.+-])[\w.+-]{4,}@[\w-]{4,}(?:\.[\w-]+)*\.(?:com|net|org|edu|io|ai|dev|app|work|cn|au)\b/gi;

/** `text` holds one character for each byte. */
export const holdsEmail = (text: string): boolean =>
  (text.match(text.includes('\0') ? emailInBinary : email) ?? []).some((address) => !placeholder.test(address));
