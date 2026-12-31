// Tries an attribution before it serves: from a real matter, a real record or an example.
import { TITLE, type Values } from '@kete/base';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { type Attribution, HOUR_CAME, latest, RECORD_MOVED } from './domain.ts';
import type { Holders } from './holders.ts';
import type { Matters } from './matters.ts';
import { type Case, CASE, checked, type Fact, FACT, json, type Kit } from './model.ts';
import { read } from './read.ts';
import { putAsWere, type Were } from './tried.ts';

const Given = z.object({
  /** A matter that happened, or another trial. */
  case: z.uuid().optional(),
  record: z.uuid().optional(),
  facts: z
    .array(z.object({ name: z.string().max(60), values: z.record(z.string(), z.unknown()) }))
    .min(1)
    .max(8)
    .optional(),
});
/** What a message from outside holds, when someone writes one to try. */
const Message = z.object({
  from: z.string().trim().min(1).max(300),
  subject: z.string().trim().max(500).default(''),
  text: z.string().trim().min(1).max(20_000),
});
type Known = Pick<Fact, 'name' | 'values' | 'outside' | 'actor'>;

export function createTrials({
  base,
  kinds,
  attributions,
  presentPlan,
  start,
  moved,
}: Kit & Holders & Matters) {
  /** Real matters it could have worked on, the newest first. */
  async function examples(
    tx: Scoped,
    id: string,
  ): Promise<{ id: string; title: string; at: Date }[]> {
    const { wake } = (await one(tx, id)).definition;
    if (!wake.facts.length) return [];
    const { rows } = await tx.query<{ id: string; title: string; at: Date }>(
      `select c.id, c.title, c.moved_at as at from cases c where c.kind = 'case' and not c.private
         and (select count(distinct f.name) from facts f where f.case_id = c.id
           and f.name = any($1::text[])) >= $2
       order by c.moved_at desc, c.id limit 30`,
      [wake.facts, wake.mode === 'all' ? wake.facts.length : 1],
    );
    return rows;
  }
  async function one(tx: Scoped, id: string) {
    const held = (await attributions(tx)).find((a) => a.id === id);
    if (!held) throw new KeteError('attribution_unknown', 404);
    return held;
  }

  /** What was known in a matter, or given to a trial, when this attribution would have begun. */
  async function knownIn(tx: Scoped, id: string, { result }: Attribution) {
    const { rows } = await tx.query<Case>(
      `select ${CASE} from cases where id = $1 and kind <> 'talk' and not private`,
      [id],
    );
    if (!rows[0]) throw new KeteError('case_unknown', 404);
    const all = await tx.query<Fact>(
      `select ${FACT} from facts where case_id = $1 and name <> $2 and ($3 or once like 'trial:%') and at < coalesce(
         (select min(at) from facts where case_id = $1 and name = $2), 'infinity') order by at, version`,
      [id, result.fact, rows[0].kind === 'case'],
    );
    return { title: rows[0].title, facts: [...latest(all.rows).values()] as Known[] };
  }
  async function fromRecord(tx: Scoped, id: string, by: Actor, { wake }: Attribution) {
    const record = await base.get(tx, { level: 'manage' }, id);
    if (wake.start?.on !== 'record' || wake.start.model !== record.model)
      throw new KeteError('record_unknown', 404);
    const model = (await base.models(tx, { level: 'manage' })).find((m) => m.id === record.model)!;
    const title = String(record.values[TITLE] ?? '');
    const values = {
      record: id,
      title,
      model: model.name,
      model_id: model.id,
      change: wake.start.change,
      fields: model.fields.filter((f) => record.values[f.key] !== undefined).map((f) => f.label),
    };
    return { title, facts: [{ name: RECORD_MOVED, values, outside: false, actor: by }] };
  }
  async function written(
    tx: Scoped,
    given: { name: string; values: Record<string, unknown> }[],
    by: Actor,
    { wake }: Attribution,
  ) {
    const others = await attributions(tx);
    const facts = given.map(({ name, values }): Known => {
      if (!wake.facts.includes(name)) throw new KeteError('fact_unknown', 404);
      if (name === 'message')
        return { name, values: read(Message, values), outside: true, actor: by };
      const from = others.find((a) => a.definition.result.fact === name)?.definition.result.fields;
      const fields = from ?? kinds.get(name.replace(/_done$/, ''))?.fields;
      if (!fields) throw new KeteError('fact_unknown', 404);
      return { name, values: checked(fields, values), outside: false, actor: by };
    });
    const [first] = facts;
    return { title: String(first!.values.subject || first!.values[TITLE] || ''), facts };
  }

  /** Opens a trial and starts it there: what comes after follows, what comes before is not done again. */
  async function tryOut(
    tx: Scoped,
    id: string,
    by: Actor,
    raw: unknown,
    /** Done again with a skill as it would be: this work alone, on the records as they were. */
    again?: { change: string; run: string; were: Were[] },
  ): Promise<string> {
    const given = read(Given, raw);
    const held = await one(tx, id);
    const { definition } = held;
    const { wake } = definition;
    const from: { title: string; facts: Known[] } = given.case
      ? await knownIn(tx, given.case, definition)
      : given.record
        ? await fromRecord(tx, given.record, by, definition)
        : given.facts
          ? await written(tx, given.facts, by, definition)
          : wake.start?.on === 'time'
            ? {
                title: '',
                facts: [
                  {
                    name: HOUR_CAME,
                    values: { at: new Date().toISOString() } as Values,
                    outside: false,
                    actor: by,
                  },
                ],
              }
            : { title: '', facts: [] };
    const wakes = from.facts.filter((f) =>
      [...wake.facts, RECORD_MOVED, HOUR_CAME].includes(f.name),
    );
    const waits =
      wake.mode === 'all' && !wakes.some((f) => [RECORD_MOVED, HOUR_CAME].includes(f.name));
    if (!wakes.length || (waits && wakes.length < wake.facts.length))
      throw new KeteError('nothing_to_try', 409);
    const { rows } = await tx.query<{ id: string }>(
      `insert into cases (space_id, kind, title, plan, created_by, tries, tries_change, tries_run)
       values (kete_space(), 'trial', $1, $2, $3, $4, $5, $6) returning id`,
      [
        from.title.trim().slice(0, 200) || definition.name,
        json({ ...(again ? {} : await presentPlan(tx)), [held.id]: held.version }),
        json(by),
        held.id,
        again?.change ?? null,
        again?.run ?? null,
      ],
    );
    const made = rows[0]!.id;
    // In the order they came, and all before the work they wake.
    for (const [n, f] of from.facts.entries())
      await tx.query(
        `insert into facts (space_id, case_id, name, version, values, outside, actor, at, once)
         values (kete_space(), $1, $2, 1, $3, $4, $5, now() - make_interval(secs => $7 / 1000.0), $6)`,
        [
          made,
          f.name,
          json(f.values),
          f.outside,
          json(f.actor),
          `trial:${made}:${f.name}`,
          from.facts.length - n,
        ],
      );
    const woken = waits ? [...wakes].sort((a, b) => (a.name < b.name ? -1 : 1)) : wakes.slice(-1);
    await start(
      tx,
      made,
      held,
      woken.map((f) => ({ name: f.name, version: 1 })),
    );
    if (again) {
      const run = await tx.query<{ id: string }>('select id from runs where case_id = $1', [made]);
      await putAsWere(tx, { case: made, id: run.rows[0]!.id }, again.were);
    }
    await moved(tx, made);
    return made;
  }

  return { examples, tryOut };
}
export type Trials = ReturnType<typeof createTrials>;
