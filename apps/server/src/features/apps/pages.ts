// The pages of an application: who sees which, and how whoever manages changes them.
import type { Access, Model } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import { AIMS, missingFor, onBoard, type Page, Quick, type Task } from '@kete/views';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Engine } from '../../engine.ts';
import type { Account } from '../accounts/index.ts';
import { openBoards } from '../views/index.ts';
import { copyRights } from './access.ts';
import type { Made } from './install.ts';
import { live, tilesFor, viewFor } from './page-made.ts';
import { Icon } from './shape.ts';
import { setTasks, TasksSet } from './tasks.ts';
import { WORDS } from './words.ts';

export interface AppRow {
  id: string;
  name: string;
  about: string;
  icon: string;
  holder: string | null;
  pages: Page[];
  tasks: Task[];
  cut: { page: Page; at: number }[];
  made: Made[];
}
export type OpenApp = Pick<
  AppRow,
  'id' | 'name' | 'about' | 'icon' | 'holder' | 'pages' | 'tasks'
> & {
  /** What its pages look at. */
  models: string[];
  /** The work it brought: what this work asks is asked in the application. */
  attributions: string[];
};
const ROW = `id, name, about, icon, pages, tasks, cut, made,
  (select a.id from agents a where a.id = holder and a.deleted_at is null) as holder`;
/** Enough for any menu; beyond, it is two applications. */
const MOST = 60;

export const apps = async (tx: Scoped) =>
  (await tx.query<AppRow>(`select ${ROW} from apps where gone_at is null order by created_at, id`))
    .rows;

/** One of them, held until the end: two screens never undo one another. */
export async function holdApp(tx: Scoped, id: string): Promise<AppRow> {
  const { rows } = await tx.query<AppRow>(
    `select ${ROW} from apps where id = $1 and gone_at is null for update of apps`,
    [id],
  );
  if (!rows[0]) throw new KeteError('app_unknown', 404);
  return rows[0];
}

/** What there is to look at, for who asks. */
async function sight(tx: Scoped, { base, views }: Engine, access: Access) {
  const models = new Map(
    (await base.models(tx, access)).map((m) => [m.id, new Set(live(m).map((f) => f.key))]),
  );
  const boards = new Map((await openBoards(tx, views, access)).map((b) => [b.id, b]));
  const kept = new Map((await views.list(tx, access)).map((v) => [v.id, v.view.model]));
  const shown = (p: Page): string[] =>
    p.model
      ? [p.model]
      : (boards.get(p.board ?? '')?.tiles.flatMap((t) => kept.get(t.view) ?? []) ?? []);
  const open = (p: Page) => (p.model ? models.has(p.model) : boards.has(p.board ?? ''));
  return {
    open,
    page: (p: Page): Page => ({
      ...p,
      views: p.views.filter((v) => kept.has(v)),
      // One that reads a field that is gone, or that is not for them, is not offered.
      ...(p.quick && {
        quick: p.quick.filter((q) =>
          q.where.every((c) => [c.field, c.than].every((f) => !f || models.get(p.model!)?.has(f))),
        ),
      }),
    }),
    modelsOf: (pages: Page[]) => [...new Set(pages.filter(open).flatMap(shown))],
  };
}

/** The applications open to who asks, each with its open pages. One of which nothing is, is not there. */
export async function appsOpenTo(
  tx: Scoped,
  engine: Engine,
  access: Access,
  whole = false,
): Promise<OpenApp[]> {
  const all = await apps(tx);
  if (!all.length) return [];
  const see = await sight(tx, engine, access);
  return all
    .map(({ id, name, about, icon, holder, pages, tasks: every, made }) => {
      const open = pages.filter(see.open).map(see.page);
      const attributions = made.flatMap((m) => (m.kind === 'attribution' ? m.id : []));
      const models = see.modelsOf(open);
      const tasks = every.filter((task) => models.includes(task.model));
      return { id, name, about, icon, holder, pages: open, models, attributions, tasks };
    })
    .filter((app) => app.pages.length || whole);
}

/** One application for whoever sets it: every page, also those that show nothing any more. */
export async function wholeApp(tx: Scoped, engine: Engine, id: string) {
  const app = await holdApp(tx, id);
  const all = { level: 'manage' } as const;
  const see = await sight(tx, engine, all);
  const models = see.modelsOf(app.pages);
  const records: Record<string, number> = {};
  for (const model of models)
    records[model] = (await engine.base.summary(tx, all, { model })).total.count;
  return {
    ...app,
    pages: app.pages.map((p) => ({ ...see.page(p), lost: !see.open(p) })),
    models,
    records,
  };
}

const Id = z.uuid();
const Name = z.string().trim().min(1).max(60);
export const Change = z.discriminatedUnion('do', [
  z.object({
    do: z.literal('app.set'),
    name: Name.optional(),
    about: z.string().trim().max(1000).optional(),
    icon: Icon.optional(),
    holder: Id.nullable().optional(),
  }),
  z.object({
    do: z.literal('page.set'),
    page: Id,
    name: Name.optional(),
    out: z.boolean().optional(),
    /** All of those it keeps at hand. */
    quick: z.array(Quick).max(12).optional(),
  }),
  z.object({ do: z.literal('page.add'), name: Name, aim: z.enum(AIMS), model: Id.optional() }),
  z.object({ do: z.literal('page.order'), pages: z.array(Id).max(MOST) }),
  z.object({ do: z.literal('page.remove'), page: Id }),
  z.object({ do: z.literal('page.back'), page: Id }),
  TasksSet,
  z.object({ do: z.literal('table.add'), name: Name, steps: z.boolean().default(true) }),
]);
export type Change = z.infer<typeof Change>;

/** Changes one application. Answers the page made or changed, when there is one. */
export async function changeApp(
  tx: Scoped,
  engine: Engine,
  id: string,
  change: Change,
  by: Pick<Account, 'id' | 'locale'>,
): Promise<{ page?: string; model?: string }> {
  const app = await holdApp(tx, id);
  let { pages, cut } = app;
  let answer: { page?: string; model?: string } = {};
  const at = (page: string) => {
    const found = pages.findIndex((p) => p.id === page);
    if (found < 0) throw new KeteError('page_unknown', 404);
    return found;
  };
  const inMenu = () => pages.filter((p) => !p.out).length;
  const add = (page: Page, where = pages.length) => {
    if (pages.length >= MOST) throw new KeteError('too_many_pages', 409, { most: MOST });
    pages = pages.toSpliced(where, 0, page);
    answer = { ...answer, page: page.id };
  };
  switch (change.do) {
    case 'app.set': {
      if (change.holder) await engine.work.agent(tx, change.holder);
      await tx.query(
        `update apps set name = $2, about = $3, icon = $4, holder = $5 where id = $1`,
        [
          id,
          change.name ?? app.name,
          change.about ?? app.about,
          change.icon ?? app.icon,
          change.holder === undefined ? app.holder : change.holder,
        ],
      );
      return answer;
    }
    case 'tasks.set':
      await setTasks(tx, engine, app, change);
      return answer;
    case 'page.set': {
      const n = at(change.page);
      const { name, out, quick } = change;
      // Otherwise one would open it on nothing.
      if (out && !pages[n]!.out && inMenu() < 2) throw new KeteError('last_page', 409);
      if (quick?.length) {
        const { model } = pages[n]!;
        if (!model) throw new KeteError('page_unfit', 422);
        // Counted once: what means nothing for this model is refused here.
        await engine.base.counts(tx, { level: 'manage' }, { model, of: quick.map((q) => q.where) });
      }
      pages = pages.with(n, {
        ...pages[n]!,
        ...(name && { name }),
        ...(out !== undefined && { out }),
        ...(quick && { quick }),
      });
      break;
    }
    case 'page.order': {
      const asked = change.pages.flatMap((p) => pages.find((x) => x.id === p) ?? []);
      // One added meanwhile on another screen stays, after the others.
      pages = [...new Set([...asked, ...pages])];
      break;
    }
    case 'page.remove': {
      const n = at(change.page);
      cut = [...cut.filter((c) => c.page.id !== change.page), { page: pages[n]!, at: n }].slice(
        -20,
      );
      pages = pages.toSpliced(n, 1);
      break;
    }
    case 'page.back': {
      const found = cut.find((c) => c.page.id === change.page);
      if (!found) throw new KeteError('page_unknown', 404);
      cut = cut.filter((c) => c !== found);
      add(found.page, found.at);
      break;
    }
    case 'page.add':
      add(await makePage(tx, engine, change, by));
      break;
    case 'table.add': {
      const near = pages.find((p) => p.model)?.model;
      const model = await makeTable(tx, engine, change, by);
      // Open to the same people as the rest of the application.
      await copyRights(tx, near, model);
      add(await makePage(tx, engine, { name: change.name, aim: 'list', model }, by));
      answer.model = model;
    }
  }
  await tx.query('update apps set pages = $2, cut = $3 where id = $1', [
    id,
    JSON.stringify(pages),
    JSON.stringify(cut),
  ]);
  return answer;
}

async function makeTable(
  tx: Scoped,
  { base }: Engine,
  { name, steps }: { name: string; steps: boolean },
  { id, locale }: Pick<Account, 'id' | 'locale'>,
): Promise<string> {
  const t = WORDS[locale];
  const model = randomUUID();
  await base.write(
    tx,
    { level: 'manage' },
    {
      actor: { kind: 'person', id },
      via: 'app',
      ops: [
        {
          kind: 'model.create',
          id: model,
          name,
          fields: [
            { kind: 'text', key: 'title', label: t.name, required: true },
            ...(steps
              ? [
                  {
                    kind: 'choice' as const,
                    key: 'step',
                    label: t.step,
                    options: t.steps,
                    step: true,
                    start: { value: t.steps[0]! },
                  },
                ]
              : []),
            { kind: 'who', key: 'who', label: t.who },
            { kind: 'date', key: 'day', label: t.day },
          ],
        },
      ],
    },
  );
  return model;
}

/** Makes what the page shows. A page the model does not allow is refused, and says what is missing. */
async function makePage(
  tx: Scoped,
  { base, views }: Engine,
  { name, aim, model: id }: { name: string; aim: Page['aim']; model?: string | undefined },
  by: Pick<Account, 'id' | 'locale'>,
): Promise<Page> {
  const all = { level: 'manage' } as const;
  const who = { id: by.id, manage: true };
  const model: Model | undefined = id
    ? (await base.models(tx, all)).find((m) => m.id === id)
    : undefined;
  if (id && !model) throw new KeteError('model_unknown', 404);
  const missing = missingFor(aim, model && live(model));
  if (missing) throw new KeteError('page_unfit', 422, { missing });
  const page: Page = { id: randomUUID(), name, aim, out: false, views: [] };
  if (onBoard(aim)) {
    const tiles = [];
    for (const { view, width } of model ? tilesFor(aim, model, by.locale) : [])
      tiles.push({ view: (await views.save(tx, all, who, { view })).id, width });
    return { ...page, board: (await views.saveBoard(tx, who, { board: { name, tiles } })).id };
  }
  const view = viewFor(aim, model!, name);
  return {
    ...page,
    model: model!.id,
    views: view ? [(await views.save(tx, all, who, { view })).id] : [],
  };
}

/** A view made on a page stays on it, for those who may see it. */
export async function hangView(tx: Scoped, app: string, page: string, view: string) {
  const { pages } = await holdApp(tx, app);
  const n = pages.findIndex((p) => p.id === page);
  if (n < 0 || !pages[n]!.model) throw new KeteError('page_unknown', 404);
  const on = pages[n]!;
  if (on.views.includes(view)) return;
  await tx.query('update apps set pages = $2 where id = $1', [
    app,
    JSON.stringify(pages.with(n, { ...on, views: [...on.views, view].slice(-40) })),
  ]);
}

/** Its pages go; its tables, its agents and what is in them stay. It may come back as it was. */
export async function setGone(tx: Scoped, id: string, gone: boolean) {
  const { rowCount } = await tx.query(
    `update apps set gone_at = case when $2 then now() end
     where id = $1 and (gone_at is null) = $2`,
    [id, gone],
  );
  if (!rowCount) throw new KeteError('app_unknown', 404);
}
