import { randomUUID } from 'node:crypto';
import { type Actor, afterCommit, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { typeOf, type FileGroup, GROUP_TYPES } from './kind.ts';
import type { FileStore } from './store.ts';
import { textOf } from './text.ts';

export interface StoredFile {
  id: string;
  name: string;
  type: string;
  size: number;
  actor: Actor;
  at: Date;
}
/** Where a file is attached. The application names the kinds: `message`, `case`, `agent`… */
export interface FilePlace {
  kind: string;
  id: string;
}

export const FILE_SIZE = 20 * 2 ** 20;
const FILE = 'f.id, f.name, f.type, f.size::float8 as size, f.actor, f.at';
const Ids = z.array(z.uuid()).max(500);

/** A name that reads well and stays on one line. */
const tidyName = (name: string) =>
  name
    // eslint-disable-next-line no-control-regex
    .replace(/[\0-\x1f\x7f\u202a-\u202e\u2066-\u2069/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(-200) || 'file';

export type PlacedFile = StoredFile & { on: FilePlace[] };
export interface FilesOptions {
  store: FileStore;
  /** What a space may keep, all files together. */
  room?: number;
  /**
   * Which places who looks may see, as a condition on `p` (a line of `file_places`), written by the
   * application. A file is seen when one of its places is, or when it is not attached yet.
   */
  visible?: string;
}

export function createFiles({ store, room = 2 * 2 ** 30, visible = 'true' }: FilesOptions) {
  const SEEN = `(exists (select 1 from file_places p where p.file_id = f.id and (${visible}))
    or not exists (select 1 from file_places p where p.file_id = f.id))`;
  const keyOf = async (tx: Scoped, id: string) =>
    `${(await tx.query<{ s: string }>('select kete_space() as s')).rows[0]!.s}/${id}`;

  /** Keeps a file. Until it is attached somewhere, only who holds its id knows of it. */
  async function add(
    tx: Scoped,
    input: { name: string; bytes: Uint8Array; actor: Actor },
  ): Promise<StoredFile> {
    const { bytes } = input;
    if (!bytes.length) throw new KeteError('file_empty');
    if (bytes.length > FILE_SIZE) throw new KeteError('file_too_large', 413);
    const { rows: used } = await tx.query<{ n: number }>(
      'select coalesce(sum(size), 0)::float8 as n from files where space_id = kete_space()',
    );
    if (used[0]!.n + bytes.length > room) throw new KeteError('no_room_left', 413);
    const id = randomUUID();
    const name = tidyName(input.name);
    const key = await keyOf(tx, id);
    // First the bytes: a line of the database never names a file that is not there.
    await store.put(key, bytes);
    try {
      const { rows } = await tx.query<StoredFile>(
        `insert into files as f (id, space_id, name, type, size, actor)
         values ($1, kete_space(), $2, $3, $4, $5) returning ${FILE}`,
        [id, name, typeOf(name, bytes), bytes.length, JSON.stringify(input.actor)],
      );
      return rows[0]!;
    } catch (error) {
      await store.remove(key);
      throw error;
    }
  }

  async function find(tx: Scoped, ids: string[]): Promise<StoredFile[]> {
    const read = Ids.safeParse(ids);
    if (!read.success) throw new KeteError('file_unknown', 404);
    const { rows } = await tx.query<StoredFile>(
      `select ${FILE} from files f where f.id = any($1::uuid[]) and f.space_id = kete_space() and ${SEEN}
       order by f.at, f.id`,
      [read.data],
    );
    if (rows.length !== new Set(read.data).size) throw new KeteError('file_unknown', 404);
    return rows;
  }
  const get = async (tx: Scoped, id: string) => (await find(tx, [id]))[0]!;

  async function attach(tx: Scoped, ids: string[], places: FilePlace[]): Promise<void> {
    if (!ids.length) return;
    await find(tx, ids);
    await tx.query(
      `insert into file_places (file_id, space_id, on_kind, on_id)
       select f, kete_space(), p.kind, p.id
       from unnest($1::uuid[]) with ordinality g(f, n),
         jsonb_to_recordset($2::jsonb) p(kind text, id text)
       order by g.n
       on conflict do nothing`,
      [ids, JSON.stringify(places)],
    );
  }

  /** What is attached to any of these places, in the order it was, each with those of them it is on. */
  async function on(tx: Scoped, places: FilePlace[]): Promise<PlacedFile[]> {
    if (!places.length) return [];
    const { rows } = await tx.query<PlacedFile>(
      `select ${FILE}, jsonb_agg(jsonb_build_object('kind', p.on_kind, 'id', p.on_id)) as on
       from files f join file_places p on p.file_id = f.id
       join jsonb_to_recordset($1::jsonb) w(kind text, id text)
         on w.kind = p.on_kind and w.id = p.on_id
       where p.space_id = kete_space() and ${SEEN} group by f.id order by min(p.position)`,
      [JSON.stringify(places)],
    );
    return rows;
  }
  /** Every file attached somewhere, the newest first, each with all its places. */
  async function list(
    tx: Scoped,
    {
      group,
      by,
      text: named,
      before,
      limit = 48,
    }: {
      group?: FileGroup;
      /** Made or sent by one of these. */
      by?: string[];
      /** In its name. */
      text?: string;
      before?: string;
      limit?: number;
    } = {},
  ): Promise<PlacedFile[]> {
    const others = Object.values(GROUP_TYPES).flat();
    const { rows } = await tx.query<PlacedFile>(
      `select ${FILE}, jsonb_agg(jsonb_build_object('kind', p.on_kind, 'id', p.on_id)
           order by p.position) as on
       from files f join file_places p on p.file_id = f.id
       where f.space_id = kete_space() and ${SEEN}
         and ($1::text[] is null or f.type like any($1))
         and ($2::text[] is null or not f.type like any($2))
         and ($3::text[] is null or f.actor ->> 'id' = any($3))
         and ($4::text is null or strpos(kete_fold(f.name), kete_fold($4)) > 0)
         and ($5::timestamptz is null or f.at < $5)
       group by f.id order by f.at desc, f.id limit $6`,
      [
        group && group !== 'document' ? GROUP_TYPES[group] : null,
        group === 'document' ? others : null,
        by ?? null,
        named?.trim() || null,
        before ?? null,
        Math.min(Math.max(limit, 1), 100),
      ],
    );
    return rows;
  }
  const isOn = async (tx: Scoped, id: string, places: FilePlace[]) =>
    (await on(tx, places)).some((f) => f.id === id);

  /** Everywhere it is attached. */
  const places = async (tx: Scoped, id: string): Promise<FilePlace[]> =>
    (
      await tx.query<FilePlace>(
        `select on_kind as kind, on_id as id from file_places
         where file_id = $1 and space_id = kete_space() order by position`,
        [id],
      )
    ).rows;

  /** Takes a file off one place. Attached nowhere any more, it is gone for good. */
  async function detach(tx: Scoped, id: string, place: FilePlace): Promise<void> {
    await get(tx, id);
    await tx.query('delete from file_places where file_id = $1 and on_kind = $2 and on_id = $3', [
      id,
      place.kind,
      place.id,
    ]);
    const left = await tx.query('select 1 from file_places where file_id = $1 limit 1', [id]);
    if (!left.rowCount) await drop(tx, id);
  }
  /** A place that no longer exists keeps nothing. */
  async function clear(tx: Scoped, place: FilePlace): Promise<void> {
    for (const { id } of await on(tx, [place])) await detach(tx, id, place);
  }
  async function drop(tx: Scoped, id: string) {
    const key = await keyOf(tx, id);
    await tx.query('delete from files where id = $1', [id]);
    afterCommit(tx, () => void store.remove(key).catch(() => {}));
  }

  async function bytes(tx: Scoped, id: string): Promise<Uint8Array<ArrayBuffer>> {
    await get(tx, id);
    const found = await store.get(await keyOf(tx, id));
    if (!found) throw new KeteError('file_unknown', 404);
    return found;
  }
  /** Its words, for whoever cannot look at it; null when there are none to read. */
  async function text(tx: Scoped, id: string): Promise<string | null> {
    return textOf((await get(tx, id)).type, await bytes(tx, id));
  }

  /** Drops what was sent and never attached. In the system scope, for every space. */
  async function tidy(tx: Scoped): Promise<number> {
    const { rows } = await tx.query<{ id: string; space: string }>(
      `delete from files f where at < now() - interval '1 day'
         and not exists (select 1 from file_places p where p.file_id = f.id)
       returning id, space_id as space`,
    );
    afterCommit(tx, () => {
      for (const { id, space } of rows) void store.remove(`${space}/${id}`).catch(() => {});
    });
    return rows.length;
  }

  /** Nothing of this space is kept any more. In the system scope. */
  async function forget(tx: Scoped, space: string): Promise<void> {
    const { rows } = await tx.query<{ id: string }>(
      'delete from files where space_id = $1 returning id',
      [space],
    );
    afterCommit(tx, () => {
      for (const { id } of rows) void store.remove(`${space}/${id}`).catch(() => {});
    });
  }

  return {
    forget,
    add,
    find,
    get,
    attach,
    on,
    list,
    isOn,
    places,
    detach,
    clear,
    bytes,
    text,
    tidy,
  };
}
export type Files = ReturnType<typeof createFiles>;
