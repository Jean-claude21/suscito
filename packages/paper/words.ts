// Texts cut to a width, and what is written at length turned into lines.

export type Measure = (text: string, size: number, bold: boolean) => number;

/** Lines no wider than this. A word too long for a line is cut where the line ends. */
export function wrapped(
  text: string,
  width: number,
  size: number,
  bold: boolean,
  measure: Measure,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    // A space that does not break stays inside its word.
    for (let word of paragraph.split(/[ \t]+/)) {
      const next = line ? `${line} ${word}` : word;
      if (next.length < 1200 && measure(next, size, bold) <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      while (word && (word.length >= 1200 || measure(word, size, bold) > width)) {
        // No line holds more letters than this, so a word without end is not measured whole.
        const letters = [...word];
        let [n, over] = [1, Math.min(letters.length, 600)];
        while (over - n > 1) {
          const half = (n + over) >> 1;
          if (measure(letters.slice(0, half).join(''), size, bold) <= width) n = half;
          else over = half;
        }
        lines.push(letters.slice(0, n).join(''));
        word = letters.slice(n).join('');
      }
      line = word;
    }
    lines.push(line);
  }
  return lines;
}

export interface Said {
  text: string;
  bold?: boolean;
  /** Before it, in the margin: a dot, a number. */
  dot?: string;
  /** How deep in a list. */
  deep?: number;
}
const plain = (text: string) =>
  text
    .replace(/!?\[([^\]]*)\]\((\S+?)\)/g, (_, said, to) => (said && said !== to ? said : to))
    .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/(?<![\w*])([*_])(?=\S)([^*_]+?)(?<=\S)\1(?![\w*])/g, '$2')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, '$1');

/** What someone wrote with titles and lists, a paragraph at a time. */
export function paragraphs(text: string): Said[] {
  const all: Said[] = [];
  let open = false;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      open = false;
      continue;
    }
    const title = /^#{1,6}\s+(.*)$/.exec(line);
    const item = /^(\s*)([-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/.exec(line);
    if (title) all.push({ text: plain(title[1]!), bold: true });
    else if (item)
      all.push({
        text: plain(item[4]!),
        dot: /\d/.test(item[2]!) ? item[2]! : '•',
        deep: Math.min(Math.floor(item[1]!.length / 2), 3),
      });
    // A line right under another is another line of it.
    else if (open && all.length) all.at(-1)!.text += `\n${plain(line.trim())}`;
    else all.push({ text: plain(line.replace(/^\s*>\s?/, '').trim()) });
    open = !title;
  }
  return all;
}
