import { KeteError } from '@kete/core';
import { FILE_SIZE, type FilePlace, isShown } from '@kete/files';
import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import {
  allowed,
  type App,
  type Asked,
  id,
  inCompany,
  may,
  me,
  type Services,
} from '../../platform/http.ts';

/** What a file may be attached to by itself; to a message, it goes with the message. */
const Place = z.templateLiteral([z.enum(['agent', 'case']), ':', z.uuid()]);
const SEND = /^\/v1\/c\/[^/]+\/files$/;

/** The one address that takes bytes, and how many. */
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
  const { files } = engine;
  const here = inCompany(db);
  const place = (raw: string | undefined): FilePlace => {
    const read = Place.safeParse(raw);
    if (!read.success) throw new KeteError('bad_request');
    const [kind = '', at = ''] = read.data.split(':');
    return { kind, id: at };
  };
  /** What an agent keeps for good is part of who it is: it is for who manages. */
  const mayPlace = (c: Asked, { kind }: FilePlace) => {
    if (!allowed(c, kind === 'case' ? 'work' : 'manage')) throw new KeteError('not_allowed', 403);
  };
  co.post('/files', may('work'), async (c) => {
    const on = c.req.query('on') ? place(c.req.query('on')) : null;
    if (on) mayPlace(c, on);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const file = await here(c, async (tx) => {
      const made = await files.add(tx, { name: c.req.query('name') ?? '', bytes, actor: me(c) });
      if (on) await files.attach(tx, [made.id], [on]);
      return made;
    });
    if (on) hub.tell(`company:${c.get('company')}`, 'files');
    return c.json(file, 201);
  });
  co.get('/files', async (c) =>
    c.json(await here(c, (tx) => files.on(tx, [place(c.req.query('on'))]))),
  );
  co.get('/files/:id', async (c) => {
    const { file, bytes } = await here(c, async (tx) => ({
      file: await files.get(tx, id(c)),
      bytes: await files.bytes(tx, id(c)),
    }));
    const shown = isShown(file.type) && c.req.query('download') === undefined;
    const type = /^text\/|json$/.test(file.type) ? 'text/plain; charset=utf-8' : file.type;
    return c.body(bytes, 200, {
      'content-type': shown ? type : 'application/octet-stream',
      'content-disposition': `${shown ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      // Nothing in it can run nor call. The reader of PDF of a browser needs to be let in.
      'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; media-src 'self'${file.type === 'application/pdf' ? '' : '; sandbox'}`,
      'cache-control': 'private, max-age=86400',
    });
  });
  co.delete('/files/:id', async (c) => {
    const on = place(c.req.query('on'));
    mayPlace(c, on);
    await here(c, (tx) => files.detach(tx, id(c), on));
    hub.tell(`company:${c.get('company')}`, 'files');
    return c.body(null, 204);
  });
}
