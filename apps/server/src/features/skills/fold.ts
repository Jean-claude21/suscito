// Reads a skill as people share them: a folder with its SKILL.md and what goes with it. Knows no database.
import { KeteError } from '@kete/core';
import { asText, type Entry, isAside } from '@kete/files';

export interface Folded {
  name: string;
  about: string;
  text: string;
  documents: Entry[];
}
/** What a skill holds at most. */
export const MOST = { files: 60, bytes: 5 * 2 ** 20 };
const MAIN = /^skill\.md$/i;
const TEXT = /\.(md|markdown|txt)$/i;

const last = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const above = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);
/** The folders that hold a skill, by their path. */
export const skillsIn = (paths: string[]): string[] =>
  paths.filter((p) => MAIN.test(last(p)) && !isAside(p)).map(above);

/** `where`: the folder chosen among several. */
export function folded(
  entries: Entry[],
  { where, called = '' }: { where?: string | undefined; called?: string } = {},
): Folded | { several: { path: string; name: string; about: string }[] } {
  const here = entries.filter((e) => !isAside(e.path));
  const roots = skillsIn(here.map((e) => e.path));
  const chosen = where === undefined ? roots : roots.filter((r) => r === where);
  if (where !== undefined && !chosen.length) throw new KeteError('skill_not_there', 422);
  if (chosen.length > 1)
    return {
      several: chosen.map((path) => {
        const { name, about } = headed(
          words(here.find((e) => above(e.path) === path && MAIN.test(last(e.path)))!),
          last(path.slice(0, -1)),
        );
        return { path, name, about };
      }),
    };
  const texts = here.filter((e) => TEXT.test(e.path));
  if (!chosen.length && texts.length > 1) throw new KeteError('skill_several_texts', 422);
  const root = chosen[0];
  const main =
    root === undefined
      ? texts[0]
      : here.find((e) => above(e.path) === root && MAIN.test(last(e.path)));
  if (!main) throw new KeteError('skill_not_there', 422);
  const from = root ?? above(main.path);
  const { name, about, text } = headed(
    words(main),
    root === undefined ? last(main.path).replace(TEXT, '') : last(from.slice(0, -1)) || called,
  );
  return {
    name,
    about,
    text,
    documents: here
      .filter((e) => e !== main && e.path.startsWith(from) && e.bytes.length)
      .map((e) => ({ ...e, path: e.path.slice(from.length) })),
  };
}

function words({ bytes }: Entry): string {
  const text = asText(bytes);
  if (text === null) throw new KeteError('skill_unreadable', 422);
  return text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
}

/** What its head says, then the method. A name made for a machine is made readable. */
export function headed(raw: string, called: string): { name: string; about: string; text: string } {
  const [whole = '', inside = ''] = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(raw) ?? [];
  const text = raw.slice(whole.length).trim();
  const head = lines(inside);
  const title = /^#\s+(.+)$/m.exec(text)?.[1]?.replace(/[*_`]/g, '').trim();
  const name = head.name || title || called;
  const spaced = name.replace(/[-_]/g, ' ');
  const isKey = /^[a-z0-9]+([-_][a-z0-9]+)*$/.test(name);
  // Its title is the same name, as a person writes it.
  const plain = !isKey ? name : title && folds(title) === folds(spaced) ? title : spaced;
  return {
    name: (plain.charAt(0).toUpperCase() + plain.slice(1)).slice(0, 60).trim(),
    about: (head.description ?? '').slice(0, 1000).trim(),
    text,
  };
}

const folds = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();

/** The first level of a YAML head: a value on its line, between quotes, or on the lines below. */
function lines(head: string): Record<string, string> {
  const found: Record<string, string> = {};
  const all = head.split('\n');
  for (let i = 0; i < all.length; i++) {
    const [, key, rest = ''] = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(all[i]!) ?? [];
    if (!key) continue;
    const below: string[] = [];
    while (i + 1 < all.length && /^(\s+\S|\s*$)/.test(all[i + 1]!)) below.push(all[++i]!.trim());
    const value = /^[|>][+-]?$/.test(rest.trim())
      ? below.join(rest.trim().startsWith('|') ? '\n' : ' ')
      : [rest.trim(), ...below].join(' ').trim();
    const [, quote, quoted] = /^(["'])([\s\S]*)\1$/.exec(value) ?? [];
    found[key.toLowerCase()] = quote
      ? quote === '"'
        ? quoted!.replace(/\\(["\\])/g, '$1')
        : quoted!.replace(/''/g, "'")
      : value.replace(/\s+#\s.*$/, '');
  }
  return found;
}
