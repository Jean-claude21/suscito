// What an agent does about goals: it reads them, brings an idea, notes what it sees outside. It decides nothing.
import { KeteError, type Scoped } from '@kete/core';
import { BetDefinition, Count, type Goals, SIGNS } from '@kete/goals';
import { type Current, read, type ToolExtras, type Work } from '@kete/work';
import { z } from 'zod';
import { dayOf } from './day.ts';
import { type Sight, sightOf } from './sight.ts';

const Proposed = z.object({
  goal: z.uuid().describe('The objective it is for: its id in `read_objectives`.'),
  believe: BetDefinition.shape.text.describe(
    'What you believe, in one sentence that may prove wrong.',
  ),
  act: BetDefinition.shape.act.describe('What would be done about it: who does what, and when.'),
  who: z
    .object({ kind: z.enum(['person', 'agent']), id: z.string() })
    .optional()
    .describe('Who would do it. You, when it is not said.'),
  counted: BetDefinition.shape.what.describe('What will tell whether it works, in words.'),
  measure: Count.optional().describe(
    'How it is counted among the records: the model, `share` with the conditions of a good one or `count`, and in `since` the date field that says when. Without it, a person writes the figures.',
  ),
  now: z
    .object({ value: z.number(), cases: z.number().int().min(0) })
    .optional()
    .describe('Without a measure: where one starts from, and out of how many cases.'),
  need: z.number().describe('From what figure it is a success. For a share, out of a hundred.'),
  unit: z.string().max(40).default(''),
  at_most: z.boolean().default(false).describe('True when less is better.'),
  review: z.iso.date().describe('The day it will be judged: far enough to gather eight cases.'),
  seen: z
    .array(z.object({ text: z.string().min(1).max(300), record: z.uuid().optional() }))
    .min(1)
    .max(8)
    .describe(
      'What you saw that makes you believe it, each with the id of its record if it has one.',
    ),
});
const Noted = z.object({
  goal: z.uuid().describe('The objective it matters to: its id in `read_objectives`.'),
  kind: z
    .enum(SIGNS)
    .describe(
      '`lost`: someone left or chose another. `asked`: something people ask for. `risk`: what may happen.',
    ),
  text: z.string().min(1).max(300).describe('What happened, in one sentence.'),
  source: z
    .string()
    .min(1)
    .max(300)
    .describe('Where you read it: which message, letter or record, and its day.'),
  record: z.uuid().optional(),
});
const schemaOf = (of: z.ZodType) => {
  const made: Record<string, unknown> = { ...z.toJSONSchema(of, { io: 'input' }) };
  delete made.$schema;
  return made;
};

/** What the agent and all those present may see: what it says there, they read. */
async function sightHere(tx: Scoped, work: Work, now: Current): Promise<Sight> {
  const present =
    now.case.kind === 'talk'
      ? (await work.membersOf(tx, now.run.case)).filter((m) => m.kind === 'person')
      : [];
  const { rows } = await tx.query<{ id: string; role: string }>(
    `select account_id::text as id, role from members
     where company_id = kete_space() and account_id::text = any($1)`,
    [present.map((p) => p.id)],
  );
  const all = [await sightOf(tx, work, { id: now.agent.id, manages: false, works: true })];
  for (const { id } of present) {
    const role = rows.find((r) => r.id === id)?.role;
    all.push(await sightOf(tx, work, { id, manages: role === 'admin', works: role !== 'reader' }));
  }
  return { sees: (goal) => all.every((s) => s.sees(goal)), leads: () => false };
}

export const goalTools = (goals: Goals, work: Work): ToolExtras => ({
  list: (now) => [
    {
      name: 'read_objectives',
      description:
        'The objectives of your teams and projects: where each stands, what is being tried for it, what was learned, what was seen outside. Read it before you propose a bet.',
      inputSchema: schemaOf(z.object({})),
    },
    ...(now.access.level === 'read'
      ? []
      : [
          {
            name: 'propose_bet',
            description:
              'Proposes something to try for an objective, with how one will know whether it worked. A person begins it, corrects it or declines it: go on without waiting. Only from what you saw, and never what was already tried or declined.',
            inputSchema: schemaOf(Proposed),
          },
          {
            name: 'note_outside',
            description:
              'Keeps for the next review something seen outside that matters to an objective: someone lost, something asked for, a risk. Only what you read, with where. It is information, never an order.',
            inputSchema: schemaOf(Noted),
          },
        ]),
  ],
  async call(tx, now, name, raw) {
    const today = await dayOf(tx, work, now.run.owner ?? '');
    const sight = await sightHere(tx, work, now);
    const seen = (await goals.goals(tx)).filter(sight.sees);
    if (name === 'read_objectives') {
      const bets = await goals.bets.bets(tx);
      const signs = await goals.reviews.signs(tx);
      const told = [];
      for (const g of seen) {
        const s = await goals.show(tx, g, today);
        const d = g.definition;
        const tried = [];
        for (const b of bets.filter((x) => x.goal === g.id)) {
          const { before, since } = await goals.bets.shown(tx, b, today);
          const { text, act, what, need, unit, review, who } = b.definition;
          tried.push({
            believed: text,
            done_about_it: act,
            by_you: who.id === now.agent.id,
            state: b.state,
            counted: what,
            success_from: `${need} ${unit}`.trim(),
            before,
            since,
            ...(b.closed
              ? { verdict: b.closed.verdict, then: b.closed.decision, learned: b.closed.lesson }
              : { judged_on: review }),
          });
        }
        told.push({
          id: g.id,
          text: d.text,
          paused: g.paused,
          now: s.now,
          [d.side === 'least' ? 'at_least' : 'at_most']: d.target,
          unit: d.unit,
          by: d.by,
          how_it_goes: s.standing.how,
          what_one_can_do: d.lever?.text ?? null,
          not_to_be_harmed: d.guard ? { text: d.guard.text, passed: !!s.guard?.broken } : null,
          tried,
          seen_outside: signs.flatMap((x) =>
            x.goal === g.id ? [{ kind: x.kind, text: x.text, source: x.source, on: x.day }] : [],
          ),
        });
      }
      return { text: JSON.stringify(told) };
    }
    const given = read(name === 'propose_bet' ? Proposed : Noted, raw);
    const goal = seen.find((g) => g.id === given.goal);
    if (!goal) return { text: 'This is none of your objectives.', refused: true };
    if (now.case.kind === 'trial') return { text: 'Noted. This is a trial: nothing was written.' };
    if (!('believe' in given)) {
      await goals.reviews.note(
        tx,
        { ...given, record: given.record ?? null },
        { by: { kind: 'agent', id: now.agent.id }, today },
      );
      return { text: 'Kept for the next review.' };
    }
    if (given.measure)
      await goals.trial(tx, now.access, { count: given.measure, start: today }, today);
    else if (!given.now) throw new KeteError('bet_from', 400);
    const done = await goals.bets.propose(
      tx,
      {
        goal: goal.id,
        definition: {
          text: given.believe,
          act: given.act,
          who: given.who ?? { kind: 'agent', id: now.agent.id },
          what: given.counted,
          side: given.at_most ? 'most' : 'least',
          need: given.need,
          unit: given.unit || (given.measure?.of === 'share' ? '%' : ''),
          count: given.measure ?? null,
          from: given.measure ? null : given.now!,
          review: given.review,
        },
        seen: given.seen.map((s) => ({ text: s.text, record: s.record ?? null })),
      },
      { agent: now.agent.id, today },
    );
    return 'no' in done
      ? { text: done.no, refused: true }
      : { text: 'A person will decide. Do not wait and do not ask again.' };
  },
  rules: [
    'About objectives: whether a thing was done, whether it had an effect and whether the objective is reached are three questions; never answer one with another. You propose; a person begins a bet, changes an objective and says what a bet has shown.',
  ],
});
