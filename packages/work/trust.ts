// An agent whose work is no longer corrected stops asking, once a person agrees; it asks again by itself
// when mistakes come back. Only for what stays here and can be undone: never for what leaves.
import { createHash } from 'node:crypto';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import type { Holders } from './holders.ts';
import { type Agent, type Ask, type HeldAttribution, json, type Kit, type Run } from './model.ts';
import type { Requests } from './requests.ts';
import { CORRECTED, SEEN } from './went.ts';

/** Works looked at before it is worth asking, and after which older ones say nothing any more. */
export const ENOUGH = 10;
/** Of these, how many corrected still make it worth asking. */
const FEW = 1;
/** Of the last ones, how many corrected make it ask again. */
const BACK = 2;
/** Still shown to a person: one in so many. */
export const ONE_IN = 5;

/** When it was done, and not when it was asked: at the limit of the month, one may wait for weeks. */
const DONE = 'coalesce(r.started_at, r.created_at)';

/** `result`: read by a person before it goes on. `change`: what it writes in the base. */
export type Opens = 'result' | 'change';
export interface Trust {
  attribution: string;
  agent: string;
  state: 'asks' | 'offered' | 'alone';
  /** What it no longer asks for, or what it could stop asking for. */
  opens: Opens[];
  since: Date | null;
  by: Actor | null;
  /** Of the last ones a person looked at since then. */
  seen: number;
  corrected: number;
}

/** What a person is asked for each time, among what may be opened. */
const asksFor = ({ definition: d }: HeldAttribution, { definition: a }: Agent): Opens[] => [
  ...(d.result.review ? (['result'] as const) : []),
  ...(a.access.level === 'propose' ? (['change'] as const) : []),
];
/** Drawn once for a work: taken up again, it is shown again. */
export const isShown = (run: string) =>
  createHash('sha256').update(run).digest().readUInt32BE(0) % ONE_IN === 0;

export function createTrust({
  signal,
  agent,
  agents,
  attributions,
  ask,
}: Kit & Holders & Requests) {
  /** One for each attribution an agent holds, when something could be opened in it. */
  async function trusts(tx: Scoped, only?: string): Promise<Trust[]> {
    const held = (await attributions(tx)).filter(
      (a) => a.enabled && a.definition.holder.kind === 'agent' && (!only || a.id === only),
    );
    if (!held.length) return [];
    const { rows } = await tx.query<Trust>(
      `select h.id as attribution, h.agent, coalesce(t.state, 'asks') as state,
         coalesce(to_jsonb(t.opens), '[]') as opens, t.since, t.actor as by,
         w.seen, w.corrected
       from unnest($1::uuid[], $2::uuid[]) h (id, agent)
       left join trusts t on t.attribution_id = h.id and t.agent_id = h.agent
       cross join lateral (
         select count(*)::int as seen, (count(*) filter (where l.corrected))::int as corrected from (
           select ${CORRECTED} as corrected from runs r join cases k on k.id = r.case_id
           where r.attribution_id = h.id and r.agent_id = h.agent and k.kind <> 'trial'
             and ${DONE} > coalesce(t.since, '-infinity') and ${SEEN}
           order by ${DONE} desc limit ${ENOUGH}) l) w`,
      [held.map((a) => a.id), held.map((a) => a.definition.holder.id)],
    );
    const known = new Map((await agents(tx)).map((a) => [a.id, a]));
    return rows.flatMap((t) => {
      const of = held.find((a) => a.id === t.attribution)!;
      const who = known.get(t.agent);
      const asks = who ? asksFor(of, who) : [];
      // What it is allowed was asked for: nothing else opened since.
      const opens = t.state === 'alone' ? t.opens.filter((o) => asks.includes(o)) : asks;
      return opens.length ? [{ ...t, opens }] : [];
    });
  }

  /** What this work goes through without being asked, unless it is one of those still shown. */
  async function freeIn(tx: Scoped, run: Run): Promise<{ free: Opens[]; shown: boolean }> {
    const { rows } = await tx.query<{ opens: Opens[] }>(
      `select opens from trusts where attribution_id = $1 and agent_id = $2 and state = 'alone'`,
      [run.attribution, run.agent],
    );
    const opens = rows[0]?.opens ?? [];
    const shown = opens.length > 0 && isShown(run.id);
    return { free: shown ? [] : opens, shown };
  }

  async function set(
    tx: Scoped,
    { attribution, agent: who }: Pick<Trust, 'attribution' | 'agent'>,
    state: Trust['state'],
    { opens = [], by = null, anew = true }: { opens?: Opens[]; by?: Actor | null; anew?: boolean },
  ) {
    await tx.query(
      `insert into trusts (space_id, attribution_id, agent_id, state, opens, actor, since)
       values (kete_space(), $1, $2, $3, $4, $5, case when $6 then now() else '-infinity' end)
       on conflict (attribution_id) do update set agent_id = excluded.agent_id, state = excluded.state,
         opens = excluded.opens, actor = excluded.actor,
         since = case when $6 then now() else trusts.since end`,
      [attribution, who, state, opens, by && json(by), anew],
    );
  }
  const withdraw = (tx: Scoped, attribution: string) =>
    tx.query(
      `update requests set state = 'withdrawn'
       where state = 'open' and kind = 'trust' and body ->> 'attribution' = $1`,
      [attribution],
    );

  /** A person looked at these works, or corrected them: what follows for how far their agent goes. */
  async function weigh(tx: Scoped, works: string[]): Promise<void> {
    if (!works.length) return;
    const { rows } = await tx.query<{ attribution: string; run: string }>(
      `select distinct on (r.attribution_id) r.attribution_id as attribution, r.id as run
       from runs r join cases k on k.id = r.case_id
       where r.id = any($1::uuid[]) and r.attribution_id is not null and k.kind <> 'trial'
       order by r.attribution_id, r.created_at desc`,
      [works],
    );
    for (const { attribution, run } of rows) {
      await tx.query('select pg_advisory_xact_lock(hashtextextended($1, 63))', [attribution]);
      const [trust] = await trusts(tx, attribution);
      if (!trust) continue;
      const { state, seen, corrected, opens } = trust;
      const { owner, definition } = await agent(tx, trust.agent);
      if (state === 'alone' && corrected >= BACK) {
        await set(tx, trust, 'asks', {});
        await signal(tx, { kind: 'asks_again', attribution, agent: trust.agent, owner });
      } else if (state === 'offered' && corrected > FEW) {
        await withdraw(tx, attribution);
        await set(tx, trust, 'asks', { anew: false });
      } else if (state === 'asks' && seen >= ENOUGH && corrected <= FEW) {
        await set(tx, trust, 'offered', { anew: false });
        const { name } = (await attributions(tx)).find((a) => a.id === attribution)!.definition;
        await ask(tx, {
          case: null,
          run,
          kind: 'trust',
          person: owner,
          body: { attribution, title: name, name: definition.name, opens, seen, corrected },
        });
      }
    }
  }

  /** A person answers what was proposed to them. */
  async function decideTrust(tx: Scoped, { body }: Ask, by: Actor, yes: boolean): Promise<void> {
    const [trust] = await trusts(tx, String(body.attribution));
    // Someone else holds it, or nothing of it is asked for any more.
    if (trust?.state !== 'offered') throw new KeteError('outdated', 409);
    const asked = body.opens as Opens[];
    const opens = trust.opens.filter((o) => asked.includes(o));
    await set(tx, trust, yes ? 'alone' : 'asks', { by, ...(yes && { opens }) });
  }
  /** Taken back by hand: it asks each time, from now on. */
  async function askAgain(tx: Scoped, attribution: string, by: Actor): Promise<void> {
    const [trust] = await trusts(tx, attribution);
    if (trust?.state !== 'alone') throw new KeteError('outdated', 409);
    await set(tx, trust, 'asks', { by });
  }

  return { trusts, freeIn, weigh, decideTrust, askAgain };
}
export type Trusting = ReturnType<typeof createTrust>;
