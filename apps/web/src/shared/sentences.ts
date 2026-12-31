// What moved between two texts, sentence by sentence, as one reads them.
export interface Bit {
  how: 'out' | 'in';
  text: string;
}
/** Beyond, comparing every sentence with every other would hold the screen. */
const MOST = 600;

/** Not after the number of a line, nor before the mark that closes what is quoted. */
const ENDS = /(?<=[.?!…])(?<!(?:^|\n)\s*\d{1,3}\.)(?!\s*[»”")\]])\s+|\n+/;
/** A text in sentences and lines, as one reads it. */
const cut = (text: string) =>
  text
    .split(ENDS)
    .map((s) => s.trim())
    .filter(Boolean);

/** The sentences that left and those that came, in the order of the text. */
export function sentences(was: string, now: string): Bit[] {
  let a = cut(was);
  let b = cut(now);
  while (a.length && b.length && a[0] === b[0]) [a, b] = [a.slice(1), b.slice(1)];
  while (a.length && b.length && a.at(-1) === b.at(-1)) [a, b] = [a.slice(0, -1), b.slice(0, -1)];
  if (a.length > MOST || b.length > MOST) {
    const [old, fresh] = [new Set(a), new Set(b)];
    return [
      ...a.filter((s) => !fresh.has(s)).map((text): Bit => ({ how: 'out', text })),
      ...b.filter((s) => !old.has(s)).map((text): Bit => ({ how: 'in', text })),
    ];
  }
  // The longest run of sentences both have, from the end.
  const long = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      long[i]![j] =
        a[i] === b[j] ? long[i + 1]![j + 1]! + 1 : Math.max(long[i + 1]![j]!, long[i]![j + 1]!);
  const bits: Bit[] = [];
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length)
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++;
      j++;
    } else if (i < a.length && (j === b.length || long[i + 1]![j]! >= long[i]![j + 1]!))
      bits.push({ how: 'out', text: a[i++]! });
    else bits.push({ how: 'in', text: b[j++]! });
  return bits;
}
