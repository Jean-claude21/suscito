import { KeteError } from '@kete/core';
import { type App, json, may, type Services } from '../../platform/http.ts';
import { fromMail, isAutomatic } from './mail.ts';
import { Incoming, receive } from './receive.ts';

/** The ways in of a company, and a message written here by hand. */
export function messageRoutes(co: App, services: Services) {
  const { companies, mailIn } = services;
  /** A message written or pasted here enters by the same way as one from outside. */
  co.post('/messages', may('work'), async (c) => {
    const read = Incoming.safeParse(await json(c));
    if (!read.success) throw new KeteError('bad_message');
    if (c.get('limit').cases !== 'write') throw new KeteError('not_allowed', 403);
    return c.json({ case: await receive(services, c.get('company'), read.data) }, 201);
  });
  co.post('/door', may('manage'), async (c) =>
    c.json({ url: await companies.openDoor(c.get('company')) }, 201),
  );
  co.get('/mail', async (c) =>
    c.json({ offered: !!mailIn, address: await companies.mailOf(c.get('company')) }),
  );
  co.post('/mail', may('manage'), async (c) => {
    if (!mailIn) throw new KeteError('not_found', 404);
    return c.json({ address: await companies.openMail(c.get('company')) }, 201);
  });
  co.delete('/mail', may('manage'), async (c) => {
    await companies.closeMail(c.get('company'));
    return c.body(null, 204);
  });
}

const HOUR = 3_600_000;
/** What a company receives in an hour: beyond, the service brings it again later. */
const MOST = 200;

/** The addresses of a company, that any tool can call and any person write to. */
export function doorRoutes(app: App, services: Services) {
  const { companies, mailIn } = services;
  const came = new Map<string, number[]>();
  const slow = (company: string) => {
    const now = Date.now();
    if (came.size > 5000) for (const [k, t] of came) if (t.at(-1)! < now - HOUR) came.delete(k);
    const times = (came.get(company) ?? []).filter((t) => t > now - HOUR);
    if (times.length >= MOST) throw new KeteError('too_many_tries', 429);
    came.set(company, [...times, now]);
  };
  // Before the address of any tool: `mail` is no token.
  app.post('/in/mail', async (c) => {
    if (!mailIn) throw new KeteError('not_found', 404);
    const told = mailIn.told(c.req.raw.headers, await c.req.text());
    const company = told && (await companies.byMail(told.to));
    // Nobody here has this address: it is not said, or one would learn which exist.
    if (!company) return c.body(null, 204);
    slow(company);
    const mail = await told.read();
    if (isAutomatic(mail)) return c.body(null, 204);
    const { message, files } = await fromMail(mail);
    await receive(services, company, message, files);
    return c.body(null, 202);
  });
  app.post('/in/:token', async (c) => {
    const company = await companies.byDoor(c.req.param('token'));
    const read = Incoming.safeParse(await json(c));
    if (!read.success) throw new KeteError('bad_message');
    return c.json({ case: await receive(services, company, read.data) }, 202);
  });
}
