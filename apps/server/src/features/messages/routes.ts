import { afterCommit, KeteError, type Scoped } from '@kete/core';
import { read } from '@kete/work';
import { z } from 'zod';
import {
  access,
  allowed,
  type App,
  type Asked,
  id,
  inCompany,
  json,
  may,
  mayAct,
  me,
  type Services,
} from '../../platform/http.ts';
import type { Mailer } from '../../platform/mail.ts';
import { createPace } from '../../platform/pace.ts';
import { addressOf, isAmong } from './address.ts';
import { createBoxes, NewBox } from './boxes.ts';
import { GROUPS, letter, letters, toRead } from './inbox.ts';
import { fromMail, machineOf } from './mail.ts';
import { Incoming, receive } from './receive.ts';
import { Settings } from './settings.ts';

type Given = Services & { mailer: Mailer; mailFrom?: string | undefined };
const Reader = z.uuid().nullable();

/** The ways in of a company, and a message written here by hand. */
export function messageRoutes(co: App, services: Given) {
  const { companies, mailIn, db, hub, engine } = services;
  const { work, base } = engine;
  const here = inCompany(db);
  const boxes = createBoxes({ ...services, work, mailIn });
  const localeOf = (c: Asked) => c.get('account').locale;
  const told = (c: Asked, tx: Scoped) =>
    afterCommit(tx, () => hub.tell(`company:${c.get('company')}`, 'work'));
  const received = () => {
    if (!mailIn) throw new KeteError('not_found', 404);
  };
  /** A message written or pasted here enters by the same way as one from outside. */
  co.post('/messages', may('work'), async (c) => {
    const given = Incoming.safeParse(await json(c));
    if (!given.success) throw new KeteError('bad_message');
    if (c.get('limit').cases !== 'write') throw new KeteError('not_allowed', 403);
    return c.json({ case: await receive(services, c.get('company'), given.data) }, 201);
  });
  co.post('/door', may('manage'), async (c) =>
    c.json({ url: await companies.openDoor(c.get('company')) }, 201),
  );

  // ---- the addresses
  co.get('/mail', async (c) => {
    const all = await here(c, boxes.list);
    const whole = allowed(c, 'manage');
    return c.json({
      offered: !!mailIn,
      boxes: whole
        ? all
        : all
            .filter((b) => b.state === 'on')
            .map(({ id, address, state, reader }) => ({ id, address, state, reader })),
    });
  });
  co.post('/mail', may('manage'), async (c) => {
    received();
    const given = read(NewBox, await json(c));
    return c.json({ id: await here(c, (tx) => boxes.add(tx, given)) }, 201);
  });
  co.post('/mail/:id/trial', may('manage'), async (c) => {
    received();
    await boxes.tryOut(c.get('company'), id(c), localeOf(c));
    return c.body(null, 204);
  });
  co.post('/mail/:id/begin', may('manage'), async (c) => {
    const { reader } = read(z.object({ reader: Reader }), await json(c));
    await here(c, async (tx) => {
      await boxes.begin(tx, id(c), reader, localeOf(c));
      told(c, tx);
    });
    return c.body(null, 204);
  });
  co.put('/mail/:id', may('manage'), async (c) => {
    const given = read(
      z.object({ reader: Reader.optional(), settings: Settings.optional() }),
      await json(c),
    );
    await here(c, async (tx) => {
      await boxes.change(tx, id(c), given, localeOf(c));
      told(c, tx);
    });
    return c.body(null, 204);
  });
  co.delete('/mail/:id', may('manage'), async (c) => {
    await here(c, async (tx) => {
      await boxes.remove(tx, id(c));
      told(c, tx);
    });
    return c.body(null, 204);
  });

  // ---- the letters
  const Page = z.object({ group: z.enum(GROUPS), before: z.iso.datetime().optional() });
  co.get('/letters', async (c) => {
    const asked = read(Page, c.req.query());
    return c.json(await here(c, (tx) => letters(tx, asked)));
  });
  co.get('/letters/count', async (c) => c.json({ n: await here(c, toRead) }));
  co.get('/letters/:id', async (c) => {
    const one = await here(c, (tx) => letter(tx, base, access(c), id(c)));
    if (!one) throw new KeteError('case_unknown', 404);
    return c.json(one);
  });
  co.post('/letters/:id', may('work'), async (c) => {
    const given = read(z.object({ do: z.enum(['take_up', 'seen', 'done']) }), await json(c));
    await here(c, async (tx) => {
      await mayAct(c, tx, id(c));
      if (!(await letter(tx, base, access(c), id(c)))) throw new KeteError('case_unknown', 404);
      if (given.do === 'take_up') await work.takeUp(tx, id(c), me(c));
      else if (given.do === 'seen') await work.seeAside(tx, id(c), me(c));
      else await work.setCase(tx, id(c), { state: 'closed' });
    });
    return c.body(null, 204);
  });
}

/** What a company receives in an hour: beyond, the service brings it again later. */
const MOST = 200;

/** The addresses of a company, that any tool can call and any person write to. */
export function doorRoutes(app: App, services: Given) {
  const { companies, mailIn, mailFrom, hub, engine } = services;
  const boxes = createBoxes({ ...services, work: engine.work, mailIn });
  const slow = createPace(MOST);
  const ours = addressOf(mailFrom ?? '');
  // Before the address of any tool: `mail` is no token.
  app.post('/in/mail', async (c) => {
    if (!mailIn) throw new KeteError('not_found', 404);
    const told = mailIn.told(c.req.raw.headers, await c.req.text());
    const found = told && (await boxes.find(told.to));
    // Nobody here has this address: it is not said, or one would learn which exist.
    if (!found) return c.body(null, 204);
    const { space, box } = found;
    slow(space);
    const mail = await told.read();
    if (box.state !== 'on') {
      if (await boxes.waiting(space, box, mail)) hub.tell(`company:${space}`, 'mail');
      return c.body(null, 204);
    }
    const from = addressOf(mail.from);
    // What we wrote ourselves never comes back in, nor what they chose to keep for themselves.
    if ((ours && from === ours) || isAmong(from, box.settings.never)) return c.body(null, 204);
    const machine = machineOf(mail);
    const { message, files } = await fromMail(mail);
    await receive(services, space, message, files, {
      box: box.address,
      machine,
      aside: !!machine && box.settings.aside[machine],
    });
    return c.body(null, 202);
  });
  app.post('/in/:token', async (c) => {
    const company = await companies.byDoor(c.req.param('token'));
    const given = Incoming.safeParse(await json(c));
    if (!given.success) throw new KeteError('bad_message');
    return c.json({ case: await receive(services, company, given.data) }, 202);
  });
}
