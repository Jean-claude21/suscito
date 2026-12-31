// The file of an application: what it holds, and how its parts name one another.
import { type Condition, type Field, Freeze, gatherOf, ModelFields, Rules } from '@kete/base';
import { KeteError } from '@kete/core';
import { onBoard, Page, Task, View } from '@kete/views';
import { AgentDefinition, Attribution, read, SkillInput, TeamDefinition } from '@kete/work';
import { PaperOf } from '../papers/index.ts';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const Id = z.uuid();
export const Key = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
/** Stands for whoever installs it: a file names no one. */
export const INSTALLER = 'installer';
/** What happens in any company, whoever does the work. */
export const EVERYWHERE = ['message'];
/** What the engine tells once something left, or was kept instead: no step gives it. */
export const ACTED = ['send_message_done', 'send_message_draft', 'use_tool_done'];

export const Icon = z.string().regex(/^[a-z]{1,30}$/);

export const AppFile = z.object({
  /** The version of this format. */
  suscito: z.literal(1),
  /** Which ready application it is. One made here has none. */
  from: Key.optional(),
  name: z.string().trim().min(1).max(60),
  about: z.string().trim().max(1000).default(''),
  icon: Icon.default('box'),
  /** The agent one asks about it. */
  holder: Id.optional(),
  models: z
    .array(
      z.object({
        id: Id,
        name: z.string().trim().min(1).max(60),
        description: z.string().trim().max(500).default(''),
        fields: ModelFields,
        rules: Rules.optional(),
        freeze: Freeze.optional(),
        /** Of another application: it leans on it when it is there, and does without otherwise. */
        guest: z.boolean().optional(),
      }),
    )
    .max(40)
    .default([]),
  /** What its agents know how to do. Their documents are files of the company, and stay there. */
  skills: z
    .array(SkillInput.required({ id: true }))
    .max(200)
    .default([]),
  agents: z
    .array(z.object({ id: Id, definition: AgentDefinition }))
    .max(40)
    .default([]),
  teams: z
    .array(z.object({ id: Id, definition: TeamDefinition, parent: Id.optional() }))
    .max(20)
    .default([]),
  attributions: z
    .array(
      z.object({
        definition: Attribution,
        enabled: z.boolean().default(true),
        team: Id.optional(),
        role: Id.optional(),
      }),
    )
    .max(100)
    .default([]),
  views: z
    .array(z.object({ id: Id, view: View }))
    .max(200)
    .default([]),
  boards: z
    .array(
      z.object({
        /** Files made before pages do not name their boards. */
        id: Id.optional(),
        name: z.string().trim().min(1).max(60),
        team: Id.optional(),
        tiles: z.array(z.object({ view: Id, width: z.number().int().min(1).max(4) })).max(40),
      }),
    )
    .max(40)
    .default([]),
  /** What one sees of it, in the order of its menu. None: one for each board and each model. */
  pages: z.array(Page).max(60).default([]),
  /** What is ready to be asked about its models. */
  tasks: z.array(Task).max(200).default([]),
  /** What the documents of its models hold. */
  papers: z
    .array(z.object({ model: Id, paper: PaperOf }))
    .max(40)
    .default([]),
  /** What its teams and its agents may do with its models. Nobody else is spoken of. */
  rights: z
    .array(
      z.object({
        who: z.object({ kind: z.enum(['team', 'agent']), id: Id }),
        model: Id,
        level: z.enum(['none', 'read', 'mine', 'write']),
      }),
    )
    .max(400)
    .default([]),
});
export type AppFile = z.infer<typeof AppFile>;
export type AppFileInput = z.input<typeof AppFile>;
export type Named = 'model' | 'skill' | 'agent' | 'team' | 'view' | 'board';

/** The same application, each thing named otherwise, everywhere it is named. */
export function renamed(file: AppFile, to: (kind: Named, id: string) => string): AppFile {
  const model = (id: string) => to('model', id);
  const skill = (id: string) => to('skill', id);
  const someone = (id: string | null) => (id && id !== INSTALLER ? to('agent', id) : id);
  const fields = <F extends Field>(list: F[]) =>
    list.map((f) => {
      if (f.kind === 'link') return { ...f, model: model(f.model) };
      const gather = gatherOf(f);
      if (gather)
        return { ...f, calc: { gather: gather.map((t) => ({ ...t, model: model(t.model) })) } };
      if (f.kind !== 'lines') return f;
      const columns = f.columns.map((c) =>
        c.kind === 'link' ? { ...c, model: model(c.model) } : c,
      );
      return { ...f, columns };
    });
  return {
    ...file,
    ...(file.holder && { holder: to('agent', file.holder) }),
    models: file.models.map((m) => ({ ...m, id: model(m.id), fields: fields(m.fields) })),
    skills: file.skills.map((s) => ({ ...s, id: skill(s.id) })),
    agents: file.agents.map(({ id, definition: d }) => ({
      id: to('agent', id),
      definition: {
        ...d,
        skills: d.skills.map(skill),
        access: {
          ...d.access,
          ...(d.access.models && {
            models: Object.fromEntries(
              Object.entries(d.access.models).map(([id, may]) => [model(id), may]),
            ),
          }),
        },
      },
    })),
    teams: file.teams.map(({ id, parent, definition: d }) => ({
      id: to('team', id),
      ...(parent && { parent: to('team', parent) }),
      definition: {
        ...d,
        skills: d.skills.map(skill),
        lead: someone(d.lead),
        roles: d.roles.map((r) => ({ ...r, who: someone(r.who) })),
        members: d.members.map((m) => (m.kind === 'agent' ? { ...m, id: to('agent', m.id) } : m)),
      },
    })),
    attributions: file.attributions.map(({ definition: d, enabled, team, role }) => {
      const { start } = d.wake;
      return {
        enabled,
        ...(team && { team: to('team', team) }),
        ...(team && role && { role }),
        definition: {
          ...d,
          holder:
            d.holder.kind === 'agent' ? { ...d.holder, id: to('agent', d.holder.id) } : d.holder,
          wake: {
            ...d.wake,
            ...(start?.on === 'record' && { start: { ...start, model: model(start.model) } }),
          },
          result: { ...d.result, fields: fields(d.result.fields) },
          ...(d.does && {
            does: d.does.kind === 'make' ? { ...d.does, model: model(d.does.model) } : d.does,
          }),
        },
      };
    }),
    views: file.views.map(({ id, view }) => ({
      id: to('view', id),
      view: { ...view, model: model(view.model) },
    })),
    boards: file.boards.map(({ id, team, ...b }) => ({
      ...b,
      ...(id && { id: to('board', id) }),
      ...(team && { team: to('team', team) }),
      tiles: b.tiles.map((t) => ({ ...t, view: to('view', t.view) })),
    })),
    pages: file.pages.map(({ model: shown, board, ...p }) => ({
      ...p,
      views: p.views.map((v) => to('view', v)),
      ...(shown && { model: model(shown) }),
      ...(board && { board: to('board', board) }),
    })),
    tasks: file.tasks.map((task) => ({
      ...task,
      model: model(task.model),
      agent: someone(task.agent),
    })),
    papers: file.papers.map((p) => ({ ...p, model: model(p.model) })),
    rights: file.rights.map(({ who, ...r }) => ({
      ...r,
      who: { ...who, id: to(who.kind, who.id) },
      model: model(r.model),
    })),
  };
}

/** Whether a condition names something of the company it comes from: a record, a file, someone. */
export const isPersonal = (c: Condition, fields: Field[]): boolean => {
  if (c.is === 'empty' || c.is === 'filled') return false;
  const kind = fields.find((f) => f.key === c.field)?.kind;
  if (kind === 'who') return [c.value].flat().some((v) => v !== 'me');
  return kind === 'link' || kind === 'file';
};

/** A field without what names something of the company it comes from. */
export const travelling = (
  f: Field,
  fields: Field[],
  fieldsOf: (model: string) => Field[],
): Field => {
  const { show, ...rest } = f;
  const next = { ...rest } as Field;
  // Without one of its conditions the sum would be another one: it is written by hand there.
  if (gatherOf(f)?.some((t) => t.where.some((c) => isPersonal(c, fieldsOf(t.model)))))
    delete (next as { calc?: unknown }).calc;
  if (show && !show.some((c) => isPersonal(c as Condition, fields))) next.show = show;
  if ('start' in next && next.start && 'value' in next.start && ['link', 'who'].includes(f.kind))
    delete next.start;
  return next;
};

const broken = (what: string) => new KeteError('app_broken', 422, { what });

/** Files made before skills stood by themselves hold them inside each agent and each team. */
function lifted(raw: object): object {
  const skills: { id: string; name: string; text: string }[] = [];
  const own = (list: unknown) =>
    !Array.isArray(list)
      ? list
      : list.map((one: { definition?: { skills?: unknown } }) => {
          const held = one?.definition?.skills;
          if (!Array.isArray(held)) return one;
          const ids = held.map((s: string | { name: string; text: string }) => {
            if (typeof s === 'string') return s;
            const same = skills.find((k) => k.name === s?.name && k.text === s?.text);
            if (same) return same.id;
            skills.push({ id: randomUUID(), name: s?.name, text: s?.text });
            return skills.at(-1)!.id;
          });
          return { ...one, definition: { ...one.definition, skills: [...new Set(ids)] } };
        });
  const { agents, teams, skills: there = [] } = raw as Record<string, unknown>;
  const next = {
    ...raw,
    ...(agents !== undefined && { agents: own(agents) }),
    ...(teams !== undefined && { teams: own(teams) }),
  };
  return skills.length ? { ...next, skills: [...(there as object[]), ...skills] } : next;
}

/** The pages of a file that names none: where one arrives, then the rest. */
function paged(file: AppFile): AppFile {
  const boards = file.boards.map((b) => ({ ...b, id: b.id ?? randomUUID() }));
  if (file.pages.length) return { ...file, boards };
  const page = (p: Pick<Page, 'name' | 'aim'> & Partial<Page>): Page => ({
    id: randomUUID(),
    out: false,
    views: [],
    ...p,
  });
  const pages = [
    ...boards.map((b, i) => page({ name: b.name, aim: i ? 'results' : 'home', board: b.id })),
    ...file.models.map((m) =>
      page({
        name: m.name,
        aim: 'list',
        model: m.id,
        views: file.views.flatMap((v) => (v.view.model === m.id ? [v.id] : [])),
      }),
    ),
  ];
  return { ...file, boards, pages };
}

/** Reads a file. One that names what it does not hold is refused whole. */
export function readApp(raw: unknown): AppFile {
  if (!raw || typeof raw !== 'object' || !('suscito' in raw)) throw broken('not_an_app');
  if (raw.suscito !== 1) throw broken('format');
  const file = paged(read(AppFile, lifted(raw)));
  const held: Record<Named, Set<string>> = {
    model: new Set(file.models.map((m) => m.id)),
    skill: new Set(file.skills.map((s) => s.id)),
    agent: new Set(file.agents.map((a) => a.id)),
    team: new Set(file.teams.map((t) => t.id)),
    view: new Set(file.views.map((v) => v.id)),
    board: new Set(file.boards.map((b) => b.id!)),
  };
  const lists = [file.models, file.skills, file.agents, file.teams, file.views, file.boards];
  if (Object.values(held).some((ids, i) => ids.size !== lists[i]!.length)) throw broken('twice');
  renamed(file, (kind, id) => {
    if (!held[kind].has(id)) throw broken(kind);
    return id;
  });
  // It says how it leans on what is not its own, and nothing of how that is seen.
  const guests = new Set(file.models.flatMap((m) => (m.guest ? [m.id] : [])));
  const speaks = [
    ...file.pages.map((p) => p.model),
    ...file.views.map((v) => v.view.model),
    ...[...file.tasks, ...file.papers, ...file.rights].map((x) => x.model),
  ];
  if (speaks.some((m) => m && guests.has(m))) throw broken('guest');
  // A page looks at one thing, and its views at the same.
  const modelOf = new Map(file.views.map((v) => [v.id, v.view.model]));
  if (file.pages.some((p) => !onBoard(p.aim) && p.views.some((v) => modelOf.get(v) !== p.model)))
    throw broken('page');
  const people = [
    ...file.attributions.map((a) => a.definition.holder),
    ...file.teams.flatMap((t) => t.definition.members),
  ];
  if (people.some((p) => p.kind === 'person' && p.id !== INSTALLER)) throw broken('person');
  const steps = file.attributions.flatMap((a) => a.definition.does ?? []);
  if (steps.some((s) => s.who !== INSTALLER)) throw broken('person');
  const roles = new Set(
    file.teams.flatMap((t) => t.definition.roles.map((r) => `${t.id} ${r.id}`)),
  );
  if (file.attributions.some((a) => a.role && !roles.has(`${a.team} ${a.role}`)))
    throw broken('role');
  const facts = file.attributions.map((a) => a.definition.result.fact);
  if (new Set(facts).size !== facts.length) throw broken('fact');
  const known = new Set([...EVERYWHERE, ...ACTED, ...facts]);
  if (file.attributions.some((a) => a.definition.wake.facts.some((f) => !known.has(f))))
    throw broken('fact');
  return file;
}
