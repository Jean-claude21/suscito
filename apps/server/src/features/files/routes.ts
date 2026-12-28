import { KeteError, type Scoped } from '@kete/core';
import { FILE_GROUPS, FILE_SIZE, type FilePlace, isShown } from '@kete/files';
import { read } from '@kete/work';
import type { Context } from 'hono';
import { isFrozen, mayWrite } from '@kete/base';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import {
  access,
  allowed,
  type App,
  type Asked,
  id,
  idsIn,
  inCompany,
  may,
  mayAct,
  me,
  type Services,
} from '../../platform/http.ts';
import { mayShapeSkill } from '../skills/index.ts';
import { partOf } from './part.ts';
import { JOINED } from './tools.ts';

/** What a file may be attached to by itself; to a message, it goes with the message. */
const Place = z.templateLiteral([
  z.enum(['agent', 'team', 'skill', 'case', JOINED]),
  ':',
  z.uuid(),
]);
const SEND = /^\/v1\/c\/[^/]+\/(files|skills\/read)$/;

/** The addresses that take bytes, and how many. */
export const fileSending = {
  is: (c: Context) => c.req.method === 'POST' && SEND.test(c.req.path),
  limit: bodyLimit({
    maxSize: FILE_SIZE,
    async onError(c) {
      // Answered before the end, a sender sees a cut line and not the reason: it is heard out, a little.
      let left = 5 * FILE_SIZE;
      const body = c.req.raw.body?.getReader();
      while (body && left > 0) {
        const { done, value } = await body.read().catch(() => ({ done: true, value: undefined }));
        if (done) break;
        left -= value!.length;
      }
      return c.json({ error: { code: 'file_too_large' } }, 413);
    },
  }),
};

export function fileRoutes(co: App, { db, engine, hub }: Services) {
  const { base, files, work } = engine;
  const here = inCompany(db);
  const place = (raw: string | undefined): FilePlace => {
    const read = Place.safeParse(raw);
    if (!read.success) throw new KeteError('bad_request');
    const [kind = '', at = ''] = read.data.split(':');
    return { kind, id: at };
  };
  /** What an agent keeps for good is part of who it is: it is for who manages. */
  const mayPlace = async (c: Asked, { kind, id }: FilePlace) => {
    if (kind === 'skill') return here(c, (tx) => mayShapeSkill(c, tx, work, id));
    if (!allowed(c, kind === 'case' || kind === JOINED ? 'work' : 'manage'))
      throw new KeteError('not_allowed', 403);
  };
  async function writable(c: Asked, tx: Scoped, record: string) {
    const entry = await base.get(tx, access(c), record);
    if (!mayWrite(access(c), entry.model)) throw new KeteError('not_allowed', 403);
    return entry;
  }
  co.post('/files', may('work'), async (c) => {
    const on = c.req.query('on') ? place(c.req.query('on')) : null;
    if (on) await mayPlace(c, on);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const file = await here(c, async (tx) => {
      // A talk one is not in is not there.
      if (on?.kind === 'case') {
        if (!(await work.titles(tx, [on.id])).length) throw new KeteError('case_unknown', 404);
        await mayAct(c, tx, on.id);
      }
      if (on?.kind === JOINED) await writable(c, tx, on.id);
      const made = await files.add(tx, { name: c.req.query('name') ?? '', bytes, actor: me(c) });
      if (on) await files.attach(tx, [made.id], [on]);
      return made;
    });
    if (on) hub.tell(`company:${c.get('company')}`, 'files');
    return c.json(file, 201);
  });
  /** What one looks for among all that went by. */
  const Search = z.object({
    group: z.enum(FILE_GROUPS).optional(),
    q: z.string().max(200).optional(),
    before: z.iso.datetime().optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  });
  const searched = (c: Asked) => {
    const { q, group, before, limit } = read(Search, c.req.query());
    const by = idsIn(c.req.query('by'));
    return {
      ...(group ? { group } : {}),
      ...(q ? { text: q } : {}),
      ...(before ? { before } : {}),
      ...(limit ? { limit } : {}),
      ...(by ? { by } : {}),
    };
  };
  co.get('/files', async (c) => {
    const { on } = c.req.query();
    if (on) {
      const places = on.split(',').slice(0, 60).map(place);
      return c.json(await here(c, (tx) => files.on(tx, places)));
    }
    return c.json(
      await here(c, async (tx) => {
        const found = await files.list(tx, searched(c));
        const cases = found.flatMap((f) => f.on.flatMap((p) => (p.kind === 'case' ? [p.id] : [])));
        const titles = await work.titles(tx, [...new Set(cases)]);
        const kept = found.flatMap((f) => f.on.flatMap((p) => (p.kind === JOINED ? [p.id] : [])));
        const records = await tx.query<{ id: string; title: string; model: string }>(
          `select id, title, model_id as model from records
           where id = any($1::uuid[]) and deleted_at is null
             and kete_reaches(kete_reach(), model_id, values, made_by)`,
          [kept],
        );
        // Where each was first given, so that one can go back there.
        return found.map((f) => ({
          ...f,
          record:
            records.rows.find((r) => f.on.some((p) => p.kind === JOINED && p.id === r.id)) ?? null,
          case: titles.find((t) => f.on.some((p) => p.kind === 'case' && p.id === t.id)) ?? null,
        }));
      }),
    );
  });
  co.get('/files/:id/about', async (c) => c.json(await here(c, (tx) => files.get(tx, id(c)))));
  co.get('/links', async (c) => c.json(await here(c, (tx) => work.linked(tx, searched(c)))));
  co.get('/files/:id', async (c) => {
    const { file, bytes } = await here(c, async (tx) => ({
      file: await files.get(tx, id(c)),
      bytes: await files.bytes(tx, id(c)),
    }));
    const shown = isShown(file.type) && c.req.query('download') === undefined;
    const type = /^text\/|json$/.test(file.type) ? 'text/plain; charset=utf-8' : file.type;
    const part = shown ? partOf(c.req.header('range'), bytes.length) : null;
    return c.body(part ? bytes.slice(part.from, part.to + 1) : bytes, part ? 206 : 200, {
      ...(part && { 'content-range': `bytes ${part.from}-${part.to}/${bytes.length}` }),
      'accept-ranges': 'bytes',
      'content-type': shown ? type : 'application/octet-stream',
      'content-disposition': `${shown ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      // Nothing in it can run nor call. The reader of PDF of a browser needs to be let in.
      'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; media-src 'self'${file.type === 'application/pdf' ? '' : '; sandbox'}`,
      'cache-control': 'private, max-age=86400',
    });
  });
  co.delete('/files/:id', async (c) => {
    const on = place(c.req.query('on'));
    await mayPlace(c, on);
    await here(c, async (tx) => {
      if (on.kind === JOINED) {
        const { model, values } = await writable(c, tx, on.id);
        const { freeze } = (await base.models(tx, access(c))).find((m) => m.id === model)!;
        // What was settled with it stays with it.
        if (isFrozen(freeze, values)) throw new KeteError('record_frozen', 409);
      }
      if (on.kind === 'case') await mayAct(c, tx, on.id);
      await files.detach(tx, id(c), on);
    });
    hub.tell(`company:${c.get('company')}`, 'files');
    return c.body(null, 204);
  });
}
