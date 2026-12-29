// What crosses the teams: people and agents gathered around one aim, for a time.
import { KeteError, type Scoped } from '@kete/core';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { follow, leavePlace } from './channels.ts';
import { Objective, Someone } from './domain.ts';
import { known, read } from './read.ts';

const Part = z.string().trim().max(120).default('');
/** Something to do, by someone of the project, for a day. */
export const Step = z.object({
  id: z.uuid().default(() => randomUUID()),
  name: z.string().trim().min(1).max(160),
  who: z.string().max(80).nullable().default(null),
  by: z.iso.date().optional(),
  done: z.boolean().default(false),
});
export type Step = z.infer<typeof Step>;

export const ProjectDefinition = z.object({
  name: z.string().trim().min(1).max(60),
  /** Why it is done. */
  why: z.string().trim().max(4000).default(''),
  /** A project without an aim is a group: there is none. */
  objective: Objective,
  /** Each with what they do in it. Nobody leaves their team. */
  members: z
    .array(
      z.discriminatedUnion('kind', [
        Someone.options[0].extend({ part: Part }),
        Someone.options[1].extend({ part: Part }),
      ]),
    )
    .max(60)
    .default([]),
  lead: z.string().max(80).nullable().default(null),
  steps: z.array(Step).max(60).default([]),
  /** Pages of applications that serve it, by id. Each one sees those open to them. */
  pages: z.array(z.uuid()).max(20).default([]),
  /** Over: it is kept, and no longer in the way. */
  ended: z.boolean().default(false),
});
export type ProjectDefinition = z.infer<typeof ProjectDefinition>;
export interface Project {
  id: string;
  definition: ProjectDefinition;
  /** Its conversation, once someone began it. */
  talk: string | null;
}
const PROJECT = `id, definition,
  (select c.id from cases c where c.project_id = projects.id) as talk`;

export async function projects(tx: Scoped): Promise<Project[]> {
  const { rows } = await tx.query<Project>(
    `select ${PROJECT} from projects order by created_at, id`,
  );
  return known(ProjectDefinition, rows);
}

/** One project, held until the end of what changes it: two changes at once never undo one another. */
async function held(tx: Scoped, id: string): Promise<Project> {
  const { rows } = await tx.query<Project>(
    `select ${PROJECT} from projects where id = $1 for update`,
    [id],
  );
  const [found] = known(ProjectDefinition, rows);
  if (!found) throw new KeteError('project_unknown', 404);
  return found;
}
const write = (tx: Scoped, { id, definition }: Omit<Project, 'talk'>) =>
  tx.query('update projects set name = $2, definition = $3 where id = $1', [
    id,
    definition.name,
    JSON.stringify(definition),
  ]);

/** Whoever leads it or has a step is of it, and nobody is in it twice. */
function whole(given: ProjectDefinition): ProjectDefinition {
  const members = given.members.filter(
    (m, i, all) => all.findIndex((o) => o.kind === m.kind && o.id === m.id) === i,
  );
  const isIn = (id: string | null) => !id || members.some((m) => m.id === id);
  if (!isIn(given.lead) || given.steps.some((s) => !isIn(s.who)))
    throw new KeteError('not_a_member', 400);
  if (new Set(given.steps.map((s) => s.id)).size !== given.steps.length)
    throw new KeteError('bad_request');
  return { ...given, members };
}

export async function saveProject(
  tx: Scoped,
  input: {
    id?: string;
    /** The steps ticked are left as they are found: ticking is a gesture of its own. */
    definition: z.input<typeof ProjectDefinition>;
  },
): Promise<Project> {
  const definition = whole(read(ProjectDefinition, input.definition));
  const agents = definition.members.flatMap((m) => (m.kind === 'agent' ? [m.id] : []));
  const found = await tx.query(
    'select 1 from agents where id = any($1::uuid[]) and deleted_at is null',
    [agents],
  );
  if (found.rowCount !== agents.length) throw new KeteError('agent_unknown', 404);
  try {
    if (input.id) {
      const was = await held(tx, input.id);
      const steps = definition.steps.map((s) => ({
        ...s,
        done: was.definition.steps.find((o) => o.id === s.id)?.done ?? s.done,
      }));
      const next = { ...was, definition: { ...definition, steps } };
      await write(tx, next);
      await follow(tx);
      return next;
    }
    const id = randomUUID();
    await tx.query(
      `insert into projects (id, space_id, name, definition) values ($1, kete_space(), $2, $3)`,
      [id, definition.name, JSON.stringify(definition)],
    );
    return { id, definition, talk: null };
  } catch (error) {
    if ((error as { constraint?: string }).constraint === 'projects_name')
      throw new KeteError('name_taken', 409);
    throw error;
  }
}

/** Says a step is done, or is not after all. `by`: only one of theirs, unless they lead it. */
export async function tickStep(
  tx: Scoped,
  id: string,
  step: string,
  done: boolean,
  by?: string,
): Promise<Project> {
  const was = await held(tx, id);
  const { definition } = was;
  const found = definition.steps.find((s) => s.id === step);
  if (!found) throw new KeteError('step_unknown', 404);
  if (by && found.who !== by && definition.lead !== by) throw new KeteError('not_allowed', 403);
  const steps = definition.steps.map((s) => (s === found ? { ...s, done } : s));
  const next = { ...was, definition: { ...definition, steps } };
  await write(tx, next);
  return next;
}

export async function removeProject(tx: Scoped, id: string): Promise<void> {
  await leavePlace(tx, { project: id });
  if (!(await tx.query('delete from projects where id = $1', [id])).rowCount)
    throw new KeteError('project_unknown', 404);
}

/** Someone who is no longer there leaves every project. Their steps stay, for someone else. */
export async function leaveProjects(tx: Scoped, who: string): Promise<void> {
  const { rows } = await tx.query<{ id: string }>(
    `select id from projects where definition -> 'members' @> $1::jsonb order by id`,
    [JSON.stringify([{ id: who }])],
  );
  for (const { id } of rows) {
    const { definition: d } = await held(tx, id);
    await write(tx, {
      id,
      definition: {
        ...d,
        members: d.members.filter((m) => m.id !== who),
        lead: d.lead === who ? null : d.lead,
        steps: d.steps.map((s) => (s.who === who ? { ...s, who: null } : s)),
      },
    });
  }
  await follow(tx);
}
