// How much agents may be called in a month: said by a person, held here, whatever machine asks.
import { KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import type { Kit } from './model.ts';
import { read } from './read.ts';

const Zone = z
  .string()
  .max(60)
  .refine((zone) => {
    try {
      return !!new Intl.DateTimeFormat('en', { timeZone: zone });
    } catch {
      return false;
    }
  });
const Caps = z.object({
  zone: Zone,
  /** `agent` null: all of them together. `works` null: no longer held. */
  caps: z
    .array(
      z.object({
        agent: z.uuid().nullable(),
        works: z.number().int().min(0).max(1_000_000).nullable(),
      }),
    )
    .max(200),
});
export type CapsInput = z.input<typeof Caps>;
/** What was called this month, and how much may be. */
export interface Cap {
  /** Null: the whole space. */
  agent: string | null;
  works: number | null;
  used: number;
  /** As far as the programs say it. */
  tokens: number;
  counted: number;
}
export interface CapsNow {
  /** When it begins again. */
  until: Date;
  caps: Cap[];
  /** Works that wait for it. */
  held: number;
}

export function createCaps({ signal }: Kit) {
  async function caps(tx: Scoped, asked: { zone?: string } = {}): Promise<CapsNow> {
    const { rows: kept } = await tx.query<{ zone: string }>('select zone from caps limit 1');
    // The month is the one of whoever set it: two readers see the same figures.
    const zone = kept[0]?.zone ?? read(Zone.default('UTC'), asked.zone);
    const { rows } = await tx.query<Cap>(
      `select w.agent, c.works, kete_called(kete_space(), w.agent, kete_month($1)) as used,
         u.tokens, u.counted
       from (select null::uuid as agent, null::timestamptz as made
             union all select id, created_at from agents where deleted_at is null) w
       left join caps c on c.agent_id is not distinct from w.agent
       cross join lateral (
         select coalesce(sum((p.used ->> 'total')::bigint), 0)::float8 as tokens,
           count(p.used)::int as counted from passes p
         where p.ended_at >= kete_month($1) and (w.agent is null or p.agent_id = w.agent)) u
       order by w.agent is not null, w.made, w.agent`,
      [zone],
    );
    const { rows: at } = await tx.query<{ until: Date; held: number }>(
      `select kete_month($1, 1) as until, (select count(*)::int from runs
         where state = 'ready' and agent_id is not null and (not_before is null or not_before <= now())
           and kete_capped(space_id, agent_id)) as held`,
      [zone],
    );
    return { ...at[0]!, caps: rows };
  }
  async function saveCaps(tx: Scoped, raw: unknown): Promise<void> {
    const { zone, caps } = read(Caps, raw);
    for (const { agent, works } of caps) {
      if (works === null) {
        await tx.query('delete from caps where agent_id is not distinct from $1', [agent]);
        continue;
      }
      if (agent) {
        const known = await tx.query('select 1 from agents where id = $1 and deleted_at is null', [
          agent,
        ]);
        if (!known.rowCount) throw new KeteError('agent_unknown', 404);
      }
      await tx.query(
        `insert into caps (space_id, agent_id, works, zone) values (kete_space(), $1, $2, $3)
         on conflict (space_id, agent_id) do update set works = excluded.works,
           told = case when excluded.works > caps.works then null else caps.told end`,
        [agent, works, zone],
      );
    }
    await tx.query('update caps set zone = $1', [zone]);
    await signal(tx, { kind: 'due', at: new Date() });
  }
  /** Those that must wait for the next month. */
  async function capped(tx: Scoped): Promise<string[]> {
    const { rows } = await tx.query<{ id: string }>(
      `select id from agents where deleted_at is null and exists (select 1 from caps)
         and kete_capped(kete_space(), id)`,
    );
    return rows.map((r) => r.id);
  }
  /** After a pass: whether one was reached, said once a month. */
  async function weighCaps(tx: Scoped, agent: string): Promise<void> {
    const { rows } = await tx.query<{ agent: string | null; works: number }>(
      `update caps set told = kete_month(zone) where (agent_id is null or agent_id = $1)
         and told is distinct from kete_month(zone)
         and kete_called(space_id, agent_id, kete_month(zone)) >= works
       returning agent_id as agent, works`,
      [agent],
    );
    for (const cap of rows) await signal(tx, { kind: 'capped', ...cap });
  }
  /**
   * What agents were called for since a day: for one team, in what it answers for; or for all. It is
   * never told apart by goal: one work may serve several.
   */
  async function calledSince(
    tx: Scoped,
    day: string,
    team: string | null,
  ): Promise<Omit<Cap, 'agent' | 'works'>> {
    const { rows } = await tx.query<Omit<Cap, 'agent' | 'works'>>(
      `select count(*)::int as used, coalesce(sum((p.used ->> 'total')::bigint), 0)::float8 as tokens,
         count(p.used)::int as counted
       from passes p left join attributions a on a.id = p.attribution_id
       where p.ended_at >= $1::date and p.how <> 'limit' and ($2::uuid is null or a.team_id = $2)`,
      [day, team],
    );
    return rows[0]!;
  }
  return { caps, saveCaps, capped, weighCaps, calledSince };
}
export type CapsKept = ReturnType<typeof createCaps>;
