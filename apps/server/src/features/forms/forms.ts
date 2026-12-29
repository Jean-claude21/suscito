// Forms open to people who have no account: kept, found by their link, and what they bring.
import { type Access, type Field, isShown, type Model, type Values } from '@kete/base';
import { type Database, inSpace, inSystem, KeteError, type Scoped } from '@kete/core';
import { randomBytes } from 'node:crypto';
import type { Engine } from '../../engine.ts';
import { apps, holdApp } from '../apps/index.ts';
import { companyFace } from '../papers/index.ts';
import { asked, firstForm, lacking, mayOpen, offered, PublicForm } from './shape.ts';

interface Row {
  id: string;
  app: string;
  page: string;
  token: string;
  open: boolean;
  form: unknown;
  received: number;
  last: Date | null;
}
const ROW = 'id, app_id as app, page_id as page, token, open, form, received, last_at as last';
const ALL: Access = { level: 'manage' };
const closed = () => new KeteError('form_closed', 404);
const newLink = () => randomBytes(16).toString('base64url');

export function createForms({ base, files }: Engine, publicUrl: string) {
  const url = (token: string) => `${publicUrl}/form/${token}`;

  /** The page and its table, for whoever sets it. */
  async function place(tx: Scoped, app: string, page: string) {
    const found = (await holdApp(tx, app)).pages.find((p) => p.id === page);
    if (!found) throw new KeteError('page_unknown', 404);
    if (found.aim !== 'form') throw new KeteError('page_unfit', 422);
    const model = (await base.models(tx, ALL)).find((m) => m.id === found.model);
    if (!model) throw new KeteError('model_unknown', 404);
    return { page: found, model };
  }
  const rowOf = async (tx: Scoped, app: string, page: string) =>
    (
      await tx.query<Row>(`select ${ROW} from forms where app_id = $1 and page_id = $2`, [
        app,
        page,
      ])
    ).rows[0];

  /** What was chosen, or what one would begin with; and what the table lets one ask. */
  async function look(tx: Scoped, app: string, id: string) {
    const { page, model } = await place(tx, app, id);
    const row = await rowOf(tx, app, id);
    const form = row ? PublicForm.parse(row.form) : firstForm(model, page.name);
    return {
      form,
      kept: !!row,
      open: row?.open ?? false,
      url: row?.open ? url(row.token) : null,
      received: row?.received ?? 0,
      last: row?.last ?? null,
      offered: offered(model).map(({ key, label, help, kind, required }) => ({
        key,
        label,
        help: help ?? '',
        kind,
        required,
      })),
      /** Open, and yet it receives nothing: the table asks for this since. */
      lacks: lacking(model, form).map((f) => f.label),
    };
  }

  async function save(
    tx: Scoped,
    { app, page: id, form, open }: { app: string; page: string; form: PublicForm; open: boolean },
  ) {
    const { model } = await place(tx, app, id);
    const can = new Set(offered(model).map((f) => f.key));
    const wrong = form.fields.find((f) => !can.has(f.key));
    if (wrong) throw new KeteError('unknown_field', 422, { key: wrong.key });
    if (open) mayOpen(model, form);
    await tx.query(
      `insert into forms (space_id, app_id, page_id, token, open, form)
       values (kete_space(), $1, $2, $3, $4, $5)
       on conflict (space_id, page_id) do update set open = excluded.open, form = excluded.form`,
      [app, id, newLink(), open, JSON.stringify(form)],
    );
  }

  /** The link given before answers nobody any more. */
  async function renew(tx: Scoped, app: string, page: string) {
    const { rowCount } = await tx.query(
      'update forms set token = $3 where app_id = $1 and page_id = $2',
      [app, page, newLink()],
    );
    if (!rowCount) throw new KeteError('page_unknown', 404);
  }

  /** All that is open to the world, for whoever answers for the company. */
  async function openOnes(tx: Scoped) {
    const { rows } = await tx.query<Row>(
      `select ${ROW} from forms where open order by last_at desc nulls last, id`,
    );
    const all = rows.length ? await apps(tx) : [];
    return rows.flatMap((row) => {
      const app = all.find((a) => a.id === row.app);
      const page = app?.pages.find((p) => p.id === row.page && p.aim === 'form');
      if (!app || !page) return [];
      return [
        {
          app: app.id,
          page: page.id,
          name: PublicForm.parse(row.form).title,
          from: `${app.name}, ${page.name}`,
          url: url(row.token),
          received: row.received,
          last: row.last,
        },
      ];
    });
  }

  /** The form this link leads to. Closed, changed, gone or never there: the same answer. */
  async function found(tx: Scoped, token: string) {
    const { rows } = await tx.query<Row>(
      `select ${ROW} from forms where token = $1 and open for update`,
      [token],
    );
    const row = rows[0];
    const page =
      row &&
      (await apps(tx))
        .find((a) => a.id === row.app)
        ?.pages.find((p) => p.id === row.page && p.aim === 'form');
    const model = page && (await base.models(tx, ALL)).find((m) => m.id === page.model);
    if (!row || !model) throw closed();
    const form = PublicForm.parse(row.form);
    const fields = asked(model, form);
    if (!fields.length || lacking(model, form).length) throw closed();
    return { row, model, form, fields };
  }
  /** Runs in the company this link belongs to, that only the link names. */
  async function through<T>(db: Database, token: string, job: (tx: Scoped) => Promise<T>) {
    const { rows } = await inSystem(db, (tx) =>
      tx.query<{ space: string }>('select space_id as space from forms where token = $1 and open', [
        token,
      ]),
    );
    if (!rows[0]) throw closed();
    return inSpace(db, rows[0].space, job);
  }

  const read = (db: Database, token: string) =>
    through(db, token, async (tx) => {
      const { form, fields } = await found(tx, token);
      const { title, intro, purpose, contact } = form;
      return { ...(await companyFace(tx, files)), title, intro, fields, purpose, contact };
    });

  /** One answer makes one record, however many times it is sent. */
  const receive = (
    db: Database,
    token: string,
    { once, values: given }: { once: string; values: Record<string, unknown> },
  ) =>
    through(db, token, async (tx) => {
      const { row, model, form, fields } = await found(tx, token);
      const mark = `form:${row.id}:${once}`;
      const before = await tx.query('select 1 from changes where once = $1', [mark]);
      if (before.rowCount) return { thanks: form.thanks };
      const values = answered(fields, given);
      const change = await base.write(tx, only(model, fields), {
        actor: { kind: 'system', id: 'form' },
        via: 'form',
        reason: form.title,
        once: mark,
        ops: [
          {
            kind: 'record.create',
            model: model.id,
            values,
            sources: Object.fromEntries(Object.keys(values).map((k) => [k, { how: 'sent' }])),
          },
        ],
      });
      if (change.state !== 'applied') throw closed();
      await tx.query('update forms set received = received + 1, last_at = now() where id = $1', [
        row.id,
      ]);
      return { thanks: form.thanks };
    });

  return { look, save, renew, openOnes, read, receive };
}
export type Forms = ReturnType<typeof createForms>;

/** Writes one table, and knows of nothing but what the form asks: a refusal can name nothing else. */
const only = (model: Model, fields: Field[]): Access => ({
  level: 'write',
  models: {
    [model.id]: {
      hidden: model.fields.map((f) => f.key).filter((k) => !fields.some((f) => f.key === k)),
    },
  },
  rest: { see: false },
});

/** What was answered, and nothing that was not asked. The form may claim more than the table does. */
function answered(fields: Field[], given: Record<string, unknown>): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(given)) {
    if (!fields.some((f) => f.key === key))
      throw new KeteError('bad_values', 422, { problems: [{ code: 'unknown_field', key }] });
    const empty =
      value === null || (typeof value === 'string' && !value.trim()) || [value].flat().length === 0;
    if (!empty) values[key] = value;
  }
  const problems = fields
    .filter((f) => f.required && isShown(f, values as Values))
    .filter((f) => (f.kind === 'checkbox' ? values[f.key] !== true : !(f.key in values)))
    .map((f) => ({ code: 'required', key: f.key }));
  if (problems.length) throw new KeteError('bad_values', 422, { problems });
  return values;
}
