// A skill as it was each time, and the small changes that make the next one.
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { json } from './model.ts';

export interface SkillVersion {
  version: number;
  name: string;
  about: string;
  text: string;
  /** Null: from before versions were kept. */
  actor: Actor | null;
  because: string;
  /** The version it went back to. */
  back: number | null;
  at: Date;
}

/** The newest first. */
export async function skillVersions(tx: Scoped, id: string): Promise<SkillVersion[]> {
  const { rows } = await tx.query<SkillVersion>(
    `select version, name, about, text, actor, because, back, at from skill_versions
     where skill_id = $1 order by version desc`,
    [id],
  );
  return rows;
}
/** Who changes it, and why. */
export interface Why {
  by?: Actor | undefined;
  because?: string | undefined;
  back?: number | undefined;
}
export async function keepVersion(
  tx: Scoped,
  id: string,
  { by, because = '', back }: Why,
): Promise<void> {
  await tx.query(
    `insert into skill_versions (space_id, skill_id, version, name, about, text, actor, because, back)
     select space_id, id, version, name, about, text, $2, $3, $4 from skills where id = $1`,
    [id, by ? json(by) : null, because.slice(0, 500), back ?? null],
  );
}

export const Edit = z.object({
  replace: z
    .string()
    .max(5000)
    .default('')
    .describe('The exact passage to replace, copied from the skill. Empty: add at the end.'),
  with: z.string().max(5000).describe('What takes its place. Empty: the passage goes away.'),
});
export type Edit = z.infer<typeof Edit>;

/** Applies small changes one after the other, or says which one cannot be. */
export function edited(text: string, edits: Edit[]): { text: string } | { wrong: string } {
  let now = text;
  for (const { replace, with: next } of edits) {
    if (!replace.trim()) {
      if (!next.trim()) return { wrong: 'An empty change changes nothing.' };
      now = `${now.trimEnd()}${now.trim() ? '\n' : ''}${next.trim()}`;
      continue;
    }
    const found = now.split(replace).length - 1;
    if (found !== 1)
      return {
        wrong: `${found ? `Found ${found} times` : 'Not found'}, word for word: ${JSON.stringify(replace.slice(0, 200))}`,
      };
    // A function: `$` in what they write is a letter like another.
    now = now.replace(replace, () => next);
  }
  return { text: now.replace(/\n{3,}/g, '\n\n').trim() };
}

export const outdated = () => new KeteError('skill_moved', 409);
