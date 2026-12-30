import { hiddenKeys, mayWrite } from '@kete/base';
import { afterCommit, KeteError, type Scoped } from '@kete/core';
import { JOINED_PAPER, openPaper } from './place.ts';
import { pagesOf, pdfOf, picture, SHEET, unwritten } from '@kete/paper';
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
  me,
  type Services,
} from '../../platform/http.ts';
import { type Mailer, NotSent } from '../../platform/mail.ts';
import { answersTo } from '../messages/index.ts';
import { describe } from './describe.ts';
import {
  firstPaper,
  keepLetterhead,
  keepPaper,
  Letterhead,
  letterhead,
  PaperOf,
  papers,
} from './settings.ts';

/** By person and hour: enough for a busy day, not to write to a whole town. */
const MOST = 30;
const Drafts = z.object({ paper: PaperOf.optional(), head: Letterhead.optional() });
const Sending = z.object({
  /** The same one twice leaves once. */
  id: z.uuid(),
  to: z.email().max(200),
  subject: z.string().trim().min(1).max(300),
  text: z.string().trim().min(1).max(20_000),
});
const HELLO = {
  fr: (what: string) => `Bonjour,\n\nVous trouverez ci-joint : ${what}.\n\nBien à vous,`,
  en: (what: string) => `Hello,\n\nPlease find attached: ${what}.\n\nKind regards,`,
};
interface Sent {
  id: string;
  name: string;
  to: string;
  by: string | null;
  at: Date;
  state: 'doing' | 'done' | 'failed' | 'unsure';
  file: string | null;
  shows: string[];
  for: string | null;
  record: string;
}
const SENT = `id, name, recipient as "to", sent_by as by, at, file_id as file, shows,
  for_id as for, record_id as record,
  -- A server that stopped in between leaves a doubt.
  case when state = 'doing' and at < now() - interval '2 minutes' then 'unsure' else state end as state`;

/** Documents made from records: how they look, what they say, and what left. */
export function paperRoutes(co: App, services: Services & { mailer: Mailer }) {
  const { db, engine, hub, mailer, companies } = services;
  const { base, files } = engine;
  const here = inCompany(db);
  const told = (c: Asked) => hub.tell(`company:${c.get('company')}`, 'base');
  const companyName = async (tx: Scoped) =>
    (await tx.query<{ name: string }>('select name from companies where id = kete_space()'))
      .rows[0]!.name;

  const made = async (c: Asked, tx: Scoped, drafts: z.output<typeof Drafts> = {}) => {
    const entry = await base.get(tx, access(c), id(c));
    const paper = drafts.paper ?? (await papers(tx))[entry.model];
    if (!paper) throw new KeteError('no_paper', 404);
    const head = drafts.head ?? (await letterhead(tx, langOf(c)));
    return {
      head,
      ...(await describe(tx, engine, access(c), entry.id, paper, head, await companyName(tx))),
    };
  };
  const answersAt = async (c: Asked) =>
    (await here(c, (tx) => answersTo(tx))) ?? c.get('account').email;
  /** Whether they see all that this document shows. */
  const opens = async (c: Asked, tx: Scoped, sent: Sent, model: string) => {
    const hidden = hiddenKeys(access(c), model);
    if (sent.shows.some((key) => hidden.includes(key))) return false;
    return !sent.for || !!(await base.get(tx, access(c), sent.for).catch(() => null));
  };

  co.get('/papers', async (c) =>
    c.json(
      await here(c, async (tx) => ({
        head: await letterhead(tx, langOf(c)),
        company: await companyName(tx),
        papers: await papers(tx),
      })),
    ),
  );
  co.put('/papers/head', may('manage'), async (c) => {
    const head = read(Letterhead, await json(c));
    await here(c, async (tx) => {
      const before = await letterhead(tx);
      const { rows } = await tx.query<{ s: string }>('select kete_space() as s');
      const place = { kind: 'letterhead', id: rows[0]!.s };
      if (head.logo && head.logo !== before.logo) {
        if (!picture(await files.bytes(tx, head.logo))) throw new KeteError('not_a_picture', 422);
        await files.attach(tx, [head.logo], [place]);
      }
      await keepLetterhead(tx, head);
      if (before.logo && before.logo !== head.logo)
        await files.detach(tx, before.logo, place).catch(() => {});
    });
    told(c);
    return c.body(null, 204);
  });
  /** What a table would show, before anyone chose. */
  co.get('/papers/:id/first', may('manage'), async (c) =>
    c.json(
      await here(c, async (tx) => {
        const model = (await base.models(tx, access(c))).find((m) => m.id === id(c));
        if (!model) throw new KeteError('model_unknown', 404);
        return firstPaper(model);
      }),
    ),
  );
  co.put('/papers/:id', may('manage'), async (c) => {
    const { paper } = read(z.object({ paper: PaperOf.nullable() }), await json(c));
    await here(c, async (tx) => {
      const model = (await base.models(tx, access(c))).find((m) => m.id === id(c));
      if (!model) throw new KeteError('model_unknown', 404);
      await keepPaper(tx, model, paper);
    });
    told(c);
    return c.body(null, 204);
  });

  /** As it would leave now; with settings not kept yet, for whoever chooses them. */
  co.post('/records/:id/paper', async (c) => {
    const drafts = read(Drafts, await json(c));
    if ((drafts.paper || drafts.head) && !allowed(c, 'manage'))
      throw new KeteError('not_allowed', 403);
    const answers = await answersAt(c);
    return c.json(
      await here(c, async (tx) => {
        const { paper, name, email, model, head } = await made(c, tx, drafts);
        const { rows } = await tx.query<Sent>(
          `select ${SENT} from sent_papers where record_id = $1 order by at desc limit 50`,
          [id(c)],
        );
        const sent = await Promise.all(
          rows.map(async ({ shows, for: _, file, ...s }) => {
            const open = await opens(c, tx, { ...s, shows, for: _, file }, model);
            return { ...s, open: open && !!file, to: open ? s.to : '' };
          }),
        );
        const what = [paper.title, paper.number].filter(Boolean).join(' ');
        return {
          name,
          sheet: SHEET,
          pages: pagesOf(paper),
          logo: head.logo,
          unwritten: unwritten(paper).slice(0, 20),
          email,
          subject: `${what}${paper.subject ? `, ${paper.subject}` : ''}`.slice(0, 300),
          text: HELLO[head.lang](what),
          answers,
          sends: mayWrite(access(c), model),
          sent,
        };
      }),
    );
  });
  co.get('/records/:id/paper.pdf', async (c) => {
    const { paper, name } = await here(c, (tx) => made(c, tx));
    return c.body(Buffer.from(await pdfOf(paper)), 200, pdfHeaders(name, true));
  });

  co.post('/records/:id/paper/send', may('work'), async (c) => {
    const given = read(Sending, await json(c));
    const begun = await here(c, async (tx) => {
      const { paper, name, shows, forId, model } = await made(c, tx);
      if (!mayWrite(access(c), model)) throw new KeteError('not_allowed', 403);
      const { rows } = await tx.query<{ n: number }>(
        `select count(*)::int as n from sent_papers
         where sent_by = $1 and at > now() - interval '1 hour'`,
        [c.get('account').id],
      );
      if (rows[0]!.n >= MOST) throw new KeteError('too_many_sent', 429);
      // Its line comes first: the second click waits here, and finds it.
      const { rowCount } = await tx.query(
        `insert into sent_papers (id, space_id, record_id, name, recipient, subject, shows, for_id, sent_by)
         values ($1, kete_space(), $2, $3, $4, $5, $6, $7, $8) on conflict (id) do nothing`,
        [given.id, id(c), name, given.to, given.subject, shows, forId, c.get('account').id],
      );
      if (!rowCount) return null;
      const bytes = await pdfOf(paper);
      const file = await files.add(tx, { name, bytes, actor: me(c) });
      await files.attach(tx, [file.id], [{ kind: JOINED_PAPER, id: given.id }]);
      await tx.query('update sent_papers set file_id = $2 where id = $1', [given.id, file.id]);
      return { bytes, name: file.name, from: paper.from.name };
    });
    if (begun) {
      const answers = await answersAt(c);
      const state = await mailer
        .send({
          to: given.to,
          subject: given.subject,
          text: given.text,
          fromName: begun.from,
          replyTo: answers,
          files: [{ name: begun.name, bytes: begun.bytes }],
          key: `paper:${given.id}`,
        })
        .then(
          () => 'done',
          (error: unknown) => (error instanceof NotSent ? 'failed' : 'unsure'),
        );
      await here(c, async (tx) => {
        await tx.query('update sent_papers set state = $2 where id = $1', [given.id, state]);
        afterCommit(tx, () => told(c));
      });
    }
    const { rows } = await here(c, (tx) =>
      tx.query<{ state: Sent['state'] }>(
        'select state from sent_papers where id = $1 and record_id = $2',
        [given.id, id(c)],
      ),
    );
    if (!rows[0]) throw new KeteError('not_found', 404);
    if (rows[0].state === 'failed') throw new KeteError('mail_refused', 502);
    return c.json({ state: rows[0].state });
  });
  /** What left, as it was, for who may see all that it shows. */
  co.get('/papers/sent/:id', async (c) => {
    const { bytes, name } = await here(c, async (tx) => {
      const { rows } = await tx.query<Sent>(`select ${SENT} from sent_papers where id = $1`, [
        id(c),
      ]);
      const sent = rows[0];
      if (!sent?.file) throw new KeteError('not_found', 404);
      const { model } = await base.get(tx, access(c), sent.record);
      if (!(await opens(c, tx, sent, model))) throw new KeteError('not_allowed', 403);
      await openPaper(tx, sent.id);
      return { name: sent.name, bytes: await files.bytes(tx, sent.file) };
    });
    return c.body(Buffer.from(bytes), 200, pdfHeaders(name, c.req.query('download') !== undefined));
  });
}

const langOf = (c: Asked) => (c.get('account').locale === 'en' ? 'en' : 'fr');
const pdfHeaders = (name: string, download: boolean) => ({
  'content-type': 'application/pdf',
  'content-disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name)}`,
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
  'cache-control': 'private, no-store',
});
