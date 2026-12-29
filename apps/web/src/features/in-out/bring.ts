// What a table brings: its columns told apart, then sent a few lines at a time.
import type { Field, Import, StoredField } from '@kete/base';
import type { Brought } from '@kete/base';
import type { Sheet } from '@kete/base/sheet';
import { call, type Json } from '../../shared/api.ts';

export type BroughtJ = Json<Brought>;
export interface Choice {
  columns: (string | null)[];
  by: string | undefined;
  over: boolean;
  adds: boolean;
  days: 'dmy' | 'mdy';
}
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    // « Price (EUR) » is « Price ».
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();

export const fillable = (f: StoredField) =>
  !['file', 'lines'].includes(f.kind) && !('calc' in f && f.calc);
/** What tells one record from another. */
export const recognises = (f: Field) =>
  f.kind === 'serial' ||
  (f.kind === 'text' && !f.long) ||
  f.kind === 'number' ||
  f.kind === 'date' ||
  (f.kind === 'link' && !f.multiple);

/** Where each column goes, by its name: the same words, then some of them. */
export function guessed(sheet: Sheet, fields: Field[]): (string | null)[] {
  const free = new Set(fields.map((f) => f.key));
  const found: (string | null)[] = sheet.head.map(() => null);
  const match = (fit: (head: string, label: string) => boolean) => {
    for (const [i, head] of sheet.head.entries()) {
      if (found[i] || !fold(head)) continue;
      const f = fields.find((f) => free.has(f.key) && fit(fold(head), fold(f.label)));
      if (!f) continue;
      found[i] = f.key;
      free.delete(f.key);
    }
  };
  match((a, b) => a === b);
  match((a, b) => Math.min(a.length, b.length) > 3 && (a.includes(b) || b.includes(a)));
  // A record has a name: the first column left, that holds words.
  if (free.has('title')) {
    const at = sheet.head.findIndex(
      (_, i) => !found[i] && sheet.rows.some((r) => /\p{L}/u.test(r[i] ?? '')),
    );
    if (at >= 0) found[at] = 'title';
  }
  return found;
}
/** Recognised by what only one record may have, else by its number, else by its name. */
export function bestKey(columns: (string | null)[], fields: Field[]): string | undefined {
  const filled = fields.filter((f) => columns.includes(f.key));
  const best =
    filled.find((f) => 'unique' in f && f.unique) ??
    filled.find((f) => f.kind === 'serial') ??
    filled.find((f) => f.key === 'title');
  return best?.key;
}

export const asked = (sheet: Sheet, choice: Choice, lang: 'fr' | 'en'): Import => ({
  columns: choice.columns.map((field) => (field ? { field } : null)),
  rows: sheet.rows,
  lines: sheet.lines,
  ...(choice.by && { by: choice.by }),
  over: choice.over,
  adds: choice.adds,
  days: choice.days,
  lang,
});

/** Lines sent together: enough to go fast, few enough to be written while one waits. */
const TOGETHER = 50;
/** Writes them all. What was read of the whole table still holds for a part of it. */
export async function send(
  address: string,
  import_: Import,
  look: BroughtJ,
  { id, name, onStep }: { id: string; name: string; onStep(done: number, all: number): void },
) {
  const out = new Set(look.skip);
  const at = import_.rows.flatMap((_, i) => (out.has(import_.lines[i]!) ? [] : [i]));
  const columns = import_.columns.map((c, i) => {
    const way = look.columns[i];
    return c && way
      ? {
          ...c,
          ...(way.days && { days: way.days }),
          ...(way.decimal && { decimal: way.decimal }),
        }
      : c;
  });
  const done = { made: 0, changed: 0, changes: [] as string[], refused: [] as BroughtJ['wrong'] };
  onStep(0, at.length);
  for (let from = 0; from < at.length; from += TOGETHER) {
    const some = at.slice(from, from + TOGETHER);
    const got = await call<BroughtJ & { change?: string }>('POST', address, {
      ...import_,
      columns,
      rows: some.map((i) => import_.rows[i]),
      lines: some.map((i) => import_.lines[i]),
      name,
      // Sent twice, it is written once.
      once: `import:${id}:${from}`,
    }).catch((error: unknown) => {
      throw Object.assign(error as Error, { done });
    });
    done.made += got.made;
    done.changed += got.changed;
    if (got.change) done.changes.push(got.change);
    done.refused.push(...got.wrong.filter((w) => w.why === 'refused'));
    onStep(Math.min(from + TOGETHER, at.length), at.length);
  }
  return done;
}
export type Sent = Awaited<ReturnType<typeof send>>;
