/** How an agent works is one text, in Markdown. Its titles make parts of it, easier to write one by one. */
export const PARTS = ['mission', 'steps', 'done', 'never', 'examples'] as const;
export type PartKey = (typeof PARTS)[number];
export type Parts = Record<PartKey, string>;

/** How people call each part, in the languages of the application. Any other title is part of a text. */
const CALLED: Record<PartKey, string[]> = {
  mission: ['mission', 'role', 'son role', 'but', 'objectif', 'purpose', 'goal', 'objective'],
  steps: [
    'etapes',
    'methode',
    'deroulement',
    'processus',
    'steps',
    'method',
    'process',
    'workflow',
  ],
  done: [
    'reussi quand',
    'criteres',
    'criteres de reussite',
    'qualite',
    'done when',
    'success criteria',
    'definition of done',
    'quality',
  ],
  never: ['jamais', 'interdits', 'a ne pas faire', 'never', 'do not', 'must not'],
  examples: ['exemples', 'exemple', 'examples', 'example'],
};
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim();
const partOf = (title: string) => PARTS.find((p) => CALLED[p].includes(fold(title)));

const NONE = (): Parts => ({ mission: '', steps: '', done: '', never: '', examples: '' });
interface Cut {
  parts: Parts;
  /** The parts that are there, in their order, with their title as it is written. */
  heads: Map<PartKey, string>;
}
/** What comes before any title is the mission. A title met twice stays where it is. */
function cut(text: string): Cut {
  const lines: Record<PartKey, string[]> = {
    mission: [],
    steps: [],
    done: [],
    never: [],
    examples: [],
  };
  const heads = new Map<PartKey, string>();
  let on: PartKey = 'mission';
  let fence = '';
  for (const line of text.split(/\r?\n/)) {
    const mark = /^\s*(```|~~~)/.exec(line)?.[1];
    if (mark && (!fence || fence === mark)) fence = fence ? '' : mark;
    const title = fence ? undefined : /^#{1,3}\s+(.+?)[\s#]*$/.exec(line)?.[1];
    const found = title && partOf(title);
    const begun = found === 'mission' && lines.mission.some((l) => l.trim());
    if (found && !heads.has(found) && !begun) {
      heads.set(found, line);
      on = found;
    } else lines[on].push(line);
  }
  const parts = NONE();
  for (const p of PARTS) parts[p] = lines[p].join('\n').trim();
  return { parts, heads };
}
export const partsOf = (text: string): Parts => cut(text).parts;
export const same = (a: Parts, b: Parts) => PARTS.every((p) => a[p].trim() === b[p].trim());

/**
 * The text made of its parts. Unchanged, it is the one it came from, to the letter; changed, its titles
 * and their order stay, and what is new takes its usual place.
 */
export function textOf(parts: Parts, from: string, titles: Record<PartKey, string>): string {
  const was = cut(from);
  if (same(parts, was.parts)) return from;
  const order = [...was.heads.keys()];
  if (!order.includes('mission')) order.unshift('mission');
  for (const [i, p] of PARTS.entries())
    if (!order.includes(p)) {
      const before = PARTS.slice(0, i).findLast((q) => order.includes(q));
      order.splice(before ? order.indexOf(before) + 1 : 0, 0, p);
    }
  return order
    .flatMap((p) => {
      const text = parts[p].trim();
      if (!text) return [];
      // Written without a title, the mission goes on without one.
      const bare = p === 'mission' && !was.heads.has(p);
      return [bare ? text : `${was.heads.get(p) ?? `## ${titles[p]}`}\n\n${text}`];
    })
    .join('\n\n');
}

/** A file brought from elsewhere: what it says of itself at its head is not for the agent. */
export const withoutHead = (text: string) =>
  text.replace(/^\uFEFF/, '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
