// Looking at all of it together: what was seen outside, and what was decided.
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { Place } from './goal.ts';
import { check } from './read.ts';

export const SIGNS = ['lost', 'asked', 'risk'] as const;
export const SignInput = z.object({
  goal: z.uuid(),
  /** Someone who left, something asked for, something that may happen. */
  kind: z.enum(SIGNS),
  text: z.string().trim().min(1).max(300),
  /** Where it was seen: without it, nobody can look again. */
  source: z.string().trim().min(1).max(300),
  record: z.uuid().nullable().default(null),
});
export interface Sign {
  id: string;
  goal: string;
  kind: (typeof SIGNS)[number];
  text: string;
  source: string;
  record: string | null;
  by: Actor;
  day: string;
  /** What was tried because of it. */
  bet: string | null;
}

export const ReviewInput = z.object({
  place: Place,
  text: z.string().trim().min(1).max(5000),
});
export interface PastReview {
  id: string;
  place: Place;
  day: string;
  by: string;
  text: string;
  figures: Record<string, number>;
}
/** Older ones are kept; nobody reads more at once. */
const SHOWN = 30;

export function createReviews() {
  async function signs(tx: Scoped): Promise<Sign[]> {
    const { rows } = await tx.query<Sign>(
      `select id, goal_id as goal, kind, text, source, record, by, day::text as day, bet_id as bet
       from goal_signs order by created_at desc, id limit 200`,
    );
    return rows;
  }
  async function note(
    tx: Scoped,
    raw: z.input<typeof SignInput>,
    { by, today }: { by: Actor; today: string },
  ): Promise<{ id: string }> {
    const { goal, kind, text, source, record } = check(SignInput, raw);
    const { rows } = await tx.query<{ id: string }>(
      `insert into goal_signs (space_id, goal_id, kind, text, source, record, by, day)
       values (kete_space(), $1, $2, $3, $4, $5, $6, $7) returning id`,
      [goal, kind, text, source, record, JSON.stringify(by), today],
    );
    return rows[0]!;
  }
  async function sign(tx: Scoped, id: string): Promise<Sign> {
    const found = (await signs(tx)).find((s) => s.id === id);
    if (!found) throw new KeteError('sign_unknown', 404);
    return found;
  }
  const used = (tx: Scoped, id: string, bet: string) =>
    tx.query('update goal_signs set bet_id = $2 where id = $1', [id, bet]);
  const dismiss = (tx: Scoped, id: string) =>
    tx.query('delete from goal_signs where id = $1', [id]);

  async function reviews(tx: Scoped): Promise<PastReview[]> {
    const { rows } = await tx.query<PastReview>(
      `select id, jsonb_build_object('kind', place_kind, 'id', place_id) as place, day::text as day,
         by, text, figures from goal_reviews order by created_at desc, id limit $1`,
      [SHOWN],
    );
    return rows;
  }
  async function finish(
    tx: Scoped,
    raw: z.input<typeof ReviewInput>,
    { by, today, figures }: { by: string; today: string; figures: Record<string, number> },
  ): Promise<{ id: string }> {
    const { place, text } = check(ReviewInput, raw);
    const { rows } = await tx.query<{ id: string }>(
      `insert into goal_reviews (space_id, place_kind, place_id, day, by, text, figures)
       values (kete_space(), $1, $2, $3, $4, $5, $6) returning id`,
      [place.kind, place.id, today, by, text, JSON.stringify(figures)],
    );
    return rows[0]!;
  }
  return { signs, sign, note, used, dismiss, reviews, finish };
}
export type Reviews = ReturnType<typeof createReviews>;
