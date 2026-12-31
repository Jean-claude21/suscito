// What agents know how to do: written once, given to agents, to teams or to every agent, opened when needed.
import { randomUUID } from 'node:crypto';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { schema } from './base-tools.ts';
import type { AgentDefinition } from './domain.ts';
import type { Current } from './passes.ts';
import { read } from './read.ts';
import { keepVersion, outdated, skillVersions, type Why } from './skill-versions.ts';
import type { Team } from './teams.ts';
import type { ToolExtras } from './tools.ts';

/** An agent reads all the names each time: beyond, it no longer chooses well. */
export const SKILLS = 40;
const SKILL = 'id, name, about, origin, everyone, version';

export const SkillInput = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1).max(60),
  about: z.string().trim().max(1000).default(''),
  text: z.string().trim().max(50_000).default(''),
  /** The address it came from. */
  origin: z.url().max(500).nullable().default(null),
});
/** Whoever holds one: an agent, all the agents of a team, or every agent. */
export type SkillHolder = { kind: 'agent' | 'team'; id: string } | { kind: 'everyone' };

export interface SkillCard {
  id: string;
  name: string;
  about: string;
  origin: string | null;
  everyone: boolean;
  version: number;
}
export interface Skill extends SkillCard {
  text: string;
}
/** With its first words, for one written without saying when to use it. */
export type ListedSkill = SkillCard & { start: string };

/** All of them, or those asked for; without their text. */
export async function skills(tx: Scoped, ids?: string[]): Promise<ListedSkill[]> {
  const { rows } = await tx.query<ListedSkill>(
    `select ${SKILL}, left(text, 300) as start from skills
     where $1::uuid[] is null or id = any($1) or everyone order by kete_fold(name)`,
    [ids ?? null],
  );
  return rows;
}
export async function skill(tx: Scoped, id: string): Promise<Skill> {
  const { rows } = await tx.query<Skill>(`select ${SKILL}, text from skills where id = $1`, [id]);
  if (!rows[0]) throw new KeteError('skill_unknown', 404);
  return rows[0];
}

/** Written, or written again: each time something of it changes, it is a new version. */
export async function saveSkill(
  tx: Scoped,
  raw: z.input<typeof SkillInput>,
  /** `expect`: the version they had before their eyes. */
  { expect, ...why }: Why & { expect?: number | undefined } = {},
): Promise<Skill> {
  const { id, name, about, text, origin } = read(SkillInput, raw);
  const old = id
    ? (await tx.query<Skill>(`select ${SKILL}, text from skills where id = $1 for update`, [id]))
        .rows[0]
    : undefined;
  if (id && !old) throw new KeteError('skill_unknown', 404);
  if (old && expect !== undefined && expect !== old.version) throw outdated();
  const same = old && old.name === name && old.about === about && old.text === text;
  const { rows } = await tx
    .query<Skill>(
      id
        ? `update skills set name = $2, about = $3, text = $4, origin = $5,
             version = version + $6::int where id = $1 returning ${SKILL}, text`
        : `insert into skills (id, space_id, name, about, text, origin, version)
           values ($1, kete_space(), $2, $3, $4, $5, $6) returning ${SKILL}, text`,
      [id ?? randomUUID(), name, about, text, origin, same ? 0 : 1],
    )
    .catch((error: { constraint?: string }) => {
      if (error.constraint === 'skills_name') throw new KeteError('skill_name_taken', 409);
      throw error;
    });
  const saved = rows[0]!;
  if (!same) await keepVersion(tx, saved.id, why);
  return saved;
}

/** As it was once: one more version, so that nothing is lost. */
export async function restoreSkill(
  tx: Scoped,
  id: string,
  version: number,
  { by, expect }: { by: Actor; expect: number },
): Promise<Skill> {
  const { origin } = await skill(tx, id);
  const was = (await skillVersions(tx, id)).find((v) => v.version === version);
  if (!was) throw new KeteError('version_unknown', 404);
  const { name, about, text } = was;
  return saveSkill(tx, { id, name, about, text, origin }, { by, expect, back: version });
}

const TABLE = { agent: 'agents', team: 'teams' } as const;
/** Gives it to someone, or takes it back. It stays in the space either way. */
export async function giveSkill(
  tx: Scoped,
  id: string,
  to: SkillHolder,
  given: boolean,
): Promise<void> {
  await skill(tx, id);
  if (to.kind === 'everyone') {
    await tx.query('update skills set everyone = $2 where id = $1', [id, given]);
    return;
  }
  const { rows } = await tx.query<{ held: string[] }>(
    `select coalesce(definition -> 'skills', '[]') as held from ${TABLE[to.kind]}
     where id = $1 ${to.kind === 'agent' ? 'and deleted_at is null' : ''} for update`,
    [to.id],
  );
  if (!rows[0]) throw new KeteError(`${to.kind}_unknown`, 404);
  const held = rows[0].held.filter((s) => s !== id);
  if (given && held.length >= SKILLS) throw new KeteError('skills_many', 409, { most: SKILLS });
  await tx.query(
    `update ${TABLE[to.kind]} set definition = jsonb_set(definition, '{skills}', $2::jsonb) where id = $1`,
    [to.id, JSON.stringify(given ? [...held, id] : held)],
  );
}

/** Taken back from all, then gone. */
export async function removeSkill(tx: Scoped, id: string): Promise<void> {
  for (const table of Object.values(TABLE))
    await tx.query(
      `update ${table} set definition = jsonb_set(definition, '{skills}', (definition -> 'skills') - $1::text)
       where definition -> 'skills' ? $1::text`,
      [id],
    );
  if (!(await tx.query('delete from skills where id = $1', [id])).rowCount)
    throw new KeteError('skill_unknown', 404);
}

/** Of those named, the ones still there: one deleted meanwhile is no longer given. */
export async function stillThere(tx: Scoped, ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const { rows } = await tx.query<{ id: string }>(
    'select id from skills where id = any($1::uuid[])',
    [ids],
  );
  return [...new Set(ids)].filter((id) => rows.some((r) => r.id === id));
}

/** All an agent has: its own, those of its teams, those of everyone. */
export const skillsOf = (tx: Scoped, own: AgentDefinition, teams: Team[]) =>
  skills(tx, [...own.skills, ...teams.flatMap((g) => g.definition.skills)]);

const bare = (text: string) =>
  text
    .replace(/[#*`>_[\]|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
/** Their names and when to use them: the methods are opened, never all told at once. */
export const tellSkills = (held: ListedSkill[]): string =>
  held.length
    ? [
        '# What you know how to do',
        'Before you do one of these, open it with `open_skill` and follow it: it is how the people here want it done. Do not say that you opened it.',
        ...held.map((s) => `- ${s.name}: ${s.about || bare(s.start).slice(0, 200)}`),
      ].join('\n')
    : '';

/** A document kept with a skill. The application keeps the files. */
export interface SkillDocument {
  id: string;
  name: string;
  program: boolean;
}
/** What the application kept with a skill. */
export type DocumentsOf = (tx: Scoped, skill: string) => Promise<SkillDocument[]>;
const Which = z.object({ skill: z.string().min(1).describe('Its name, as you were told it.') });

export const skillTools = (
  opening: (tx: Scoped, now: Current, id: string) => Promise<string>,
  documentsOf: DocumentsOf = async () => [],
): ToolExtras => ({
  list: (now) =>
    now.skills.length
      ? [
          {
            name: 'open_skill',
            description:
              'Opens one thing you know how to do: the method to follow, and the documents that go with it. Call it before you do what it is for.',
            inputSchema: schema(Which),
          },
        ]
      : [],
  async call(tx, now, _name, raw) {
    const asked = read(Which, raw).skill.trim().toLowerCase();
    const found = now.skills.find((s) => s.name.toLowerCase() === asked || s.id === asked);
    if (!found)
      return {
        text: `You have no such skill. Yours: ${now.skills.map((s) => s.name).join(', ')}.`,
        refused: true,
      };
    const { name } = found;
    const text = await opening(tx, now, found.id);
    const documents = await documentsOf(tx, found.id);
    return {
      text: [
        `# ${name}\n${text}`,
        documents.length
          ? `# Its documents\nRead one with \`read_file\` when the method calls for it.\n${documents
              .map(
                (d) =>
                  `- ${d.name}: ${d.id}${d.program ? ' (a program: nothing runs it here, do by yourself what it does)' : ''}`,
              )
              .join('\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
    };
  },
});
