/** Beyond, a voice tires who listens: they read the rest. */
const LONGEST = 5000;

/** What is said of a text that is laid out: its words, without its signs, its tables nor its code. */
export function aloud(text: string, rest: string): string {
  const words = text
    .replace(/```[\s\S]*?(```|$)/g, '\n')
    .split('\n')
    .filter((line) => !/^\s*(\||[-*_=]{3,}\s*$)/.test(line))
    .map((line) =>
      line
        .replace(/^\s*(#{1,6}|>+|[-*+])\s+/, '')
        .replace(/^\[[ x]\]\s+/i, '')
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/https?:\/\/\S+/g, '')
        .replace(/(\*\*|__|~~|`)/g, '')
        .replace(/(^|[^\p{L}\p{N}])[*_](\S(?:.*?\S)?)[*_](?![\p{L}\p{N}])/gu, '$1$2')
        .trim(),
    )
    .filter(Boolean)
    // Each line ends: a title or a point of a list does not run into the next.
    .map((line) => (/[.!?:;,…]$/.test(line) ? line : `${line}.`))
    .join('\n');
  if (words.length <= LONGEST) return words;
  const some = words.slice(0, LONGEST);
  const end = Math.max(...['. ', '.\n', '? ', '! '].map((stop) => some.lastIndexOf(stop)));
  return `${some.slice(0, end > LONGEST / 2 ? end + 1 : LONGEST)}\n${rest}`;
}
