import type { Access, Base, Field, Model } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { usable, View, type ViewInput } from './view.ts';

const Tile = z.object({ view: z.uuid(), width: z.number().int().min(1).max(4).default(2) });
export type Tile = z.infer<typeof Tile>;
export const Board = z.object({
  name: z.string().trim().min(1).max(60),
  tiles: z.array(Tile).max(40).default([]),
});
export type BoardInput = z.input<typeof Board>;

export interface KeptView {
  id: string;
  view: View;
  /** Something it relied on is gone: this is what is left of it. */
  lost: boolean;
  owner: string;
  private: boolean;
  version: number;
}
export interface KeptBoard extends z.infer<typeof Board> {
  id: string;
  about: string | null;
  owner: string;
  private: boolean;
  version: number;
}
/** Who writes. `manage`: may change what others made for everyone. */
export interface Who {
  id: string;
  manage: boolean;
}
export interface ViewsOptions {
  base: Pick<Base, 'models'>;
  /** Told of every change, inside its transaction. */
  onChange?: (tx: Scoped) => Promise<void>;
}
interface ViewRow extends Omit<KeptView, 'view' | 'lost'> {
  definition: View;
}

const VIEW = 'id, definition, owner, private, version';
const BOARD = 'id, name, about, tiles, owner, private, version';

/** Every method runs inside a space, with someone who looks: a private view is not there for another. */
export function createViews({ base, onChange }: ViewsOptions) {
  const changed = async (tx: Scoped) => onChange?.(tx);
  const live = (m: Model) => m.fields.filter((f) => !f.archived) as Field[];

  /** What someone may change: theirs, or everyone's when they manage. */
  async function hold(tx: Scoped, table: 'views' | 'boards', id: string, by: Who, expect?: number) {
    const { rows } = await tx.query<{ owner: string; version: number }>(
      `select owner, version from ${table} where id = $1 for update`,
      [id],
    );
    if (!rows[0]) throw new KeteError(table === 'views' ? 'view_unknown' : 'board_unknown', 404);
    if (rows[0].owner !== by.id && !by.manage) throw new KeteError('not_allowed', 403);
    if (expect !== undefined && expect !== rows[0].version)
      throw new KeteError('changed_since', 409, { version: rows[0].version });
  }

  /** The views of one model, or of all that this access sees, in the order they were set. */
  async function list(tx: Scoped, access: Access, model?: string): Promise<KeptView[]> {
    const models = await base.models(tx, access);
    const { rows } = await tx.query<ViewRow>(
      `select ${VIEW} from views where model_id = any($1::uuid[])
       and ($2::uuid is null or model_id = $2) order by position, id`,
      [models.map((m) => m.id), model ?? null],
    );
    return rows.map(({ definition, ...row }) => ({
      ...row,
      ...usable(View.parse(definition), live(models.find((m) => m.id === definition.model)!)),
    }));
  }

  async function save(
    tx: Scoped,
    access: Access,
    by: Who,
    input: { id?: string; view: ViewInput; private?: boolean; expect?: number },
  ): Promise<KeptView> {
    const view = parse(View, input.view);
    const model = (await base.models(tx, access)).find((m) => m.id === view.model);
    if (!model) throw new KeteError('model_unknown', 404);
    // Kept only when it holds: what is lost later is another matter.
    if (usable(view, live(model)).lost) throw new KeteError('view_incomplete', 422);
    let id = input.id;
    const { private: own = false } = input;
    if (id) {
      await hold(tx, 'views', id, by, input.expect);
      await tx.query(
        `update views set definition = $2, private = $3, version = version + 1
         where id = $1 and model_id = $4`,
        [id, JSON.stringify(view), own, view.model],
      );
    } else {
      const { rows } = await tx.query<{ id: string }>(
        `insert into views (space_id, model_id, definition, owner, private, position)
         select kete_space(), $1, $2, $3, $4, coalesce(max(position), 0) + 1 from views returning id`,
        [view.model, JSON.stringify(view), by.id, own],
      );
      id = rows[0]!.id;
    }
    await changed(tx);
    return (await list(tx, access, view.model)).find((v) => v.id === id)!;
  }

  async function remove(tx: Scoped, by: Who, id: string): Promise<void> {
    await hold(tx, 'views', id, by);
    await tx.query('delete from views where id = $1', [id]);
    await tx.query(
      `update boards set version = version + 1,
         tiles = coalesce((select jsonb_agg(t order by n) from jsonb_array_elements(tiles)
           with ordinality a(t, n) where t ->> 'view' <> $1), '[]')
       where tiles @> jsonb_build_array(jsonb_build_object('view', $1::text))`,
      [id],
    );
    await changed(tx);
  }

  /** Sets views in this order, among themselves. */
  async function arrange(tx: Scoped, by: Who, ids: string[]): Promise<void> {
    const read = parse(z.array(z.uuid()).max(200), ids);
    for (const id of read) await hold(tx, 'views', id, by);
    await tx.query(
      `update views v set position = p.position from (
         select id, (array(select position from views where id = any($1::uuid[]) order by position))[n] as position
         from unnest($1::uuid[]) with ordinality u(id, n)) p where p.id = v.id`,
      [read],
    );
    await changed(tx);
  }

  async function boards(tx: Scoped): Promise<KeptBoard[]> {
    return (await tx.query<KeptBoard>(`select ${BOARD} from boards order by position, id`)).rows;
  }

  async function saveBoard(
    tx: Scoped,
    by: Who,
    input: {
      id?: string;
      board: BoardInput;
      about?: string | null;
      private?: boolean;
      expect?: number;
    },
  ): Promise<KeptBoard> {
    const { name, tiles } = parse(Board, input.board);
    if (input.id) await hold(tx, 'boards', input.id, by, input.expect);
    // A view added is one that its author sees; those already there stay, seen or not.
    const ids = tiles.map((t) => t.view);
    const { rows: unknown } = await tx.query(
      `select 1 from unnest($1::uuid[]) t(id) where not exists (select 1 from views v where v.id = t.id)
         and not exists (select 1 from boards b where b.id = $2
           and b.tiles @> jsonb_build_array(jsonb_build_object('view', t.id::text)))`,
      [ids, input.id ?? null],
    );
    if (unknown.length) throw new KeteError('view_unknown', 404);
    const values = [name, input.about ?? null, JSON.stringify(tiles), input.private ?? false];
    const { rows } = await tx.query<KeptBoard>(
      input.id
        ? `update boards set name = $1, about = $2, tiles = $3, private = $4, version = version + 1
           where id = $5 returning ${BOARD}`
        : `insert into boards (space_id, name, about, tiles, private, owner, position)
           select kete_space(), $1, $2, $3, $4, $5, coalesce(max(position), 0) + 1 from boards
           returning ${BOARD}`,
      [...values, input.id ?? by.id],
    );
    await changed(tx);
    return rows[0]!;
  }

  async function removeBoard(tx: Scoped, by: Who, id: string): Promise<void> {
    await hold(tx, 'boards', id, by);
    await tx.query('delete from boards where id = $1', [id]);
    await changed(tx);
  }

  return { list, save, remove, arrange, boards, saveBoard, removeBoard };
}
export type Views = ReturnType<typeof createViews>;

function parse<S extends z.ZodType>(schema: S, raw: unknown): z.output<S> {
  const read = schema.safeParse(raw);
  if (read.success) return read.data;
  throw new KeteError('bad_request', 400, {
    issues: read.error.issues.slice(0, 20).map((i) => ({ at: i.path.join('.'), what: i.message })),
  });
}
