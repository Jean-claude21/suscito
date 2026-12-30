// The addresses of a company whose messages come here: joined, tried, set, then left.
import { type Database, inSpace, inSystem, KeteError, type Scoped } from '@kete/core';
import type { Work } from '@kete/work';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { MailCome, MailIn } from '../../platform/mail-in.ts';
import type { Mailer } from '../../platform/mail.ts';
import { createPace } from '../../platform/pace.ts';
import { addressOf } from './address.ts';
import { readerOf } from './reader.ts';
import { Settings } from './settings.ts';
import { trialMail } from './words.ts';

const MOST = 10;
/** What is written to an address nobody proved to hold is counted. */
const TRIALS = 10;

export const NewBox = z.object({
  address: z.email().max(254).toLowerCase(),
  via: z.enum(['gmail', 'outlook', 'other']),
});
interface Row {
  id: string;
  address: string;
  local: string;
  via: z.output<typeof NewBox>['via'];
  state: 'waiting' | 'tried' | 'on';
  trial: string | null;
  tried: Date | null;
  confirm: { code: string; link: string | null } | null;
  attribution: string | null;
  settings: Settings;
}
export type Box = Omit<Row, 'local' | 'trial' | 'attribution'> & {
  /** Where the messages are to be sent on. */
  to: string;
  /** The agent that reads them. */
  reader: string | null;
};
const ROW = `id, address, local, via, state, trial, tried_at as tried, confirm,
  attribution_id as attribution, settings`;
const whole = (row: Row): Row => ({ ...row, settings: Settings.parse(row.settings) });

export async function boxesIn(tx: Scoped): Promise<Row[]> {
  const { rows } = await tx.query<Row>(
    `select ${ROW} from mail_boxes where space_id = kete_space() order by created_at, id`,
  );
  return rows.map(whole);
}
/** Where an answer goes: the address this matter came by, or the first one. */
export async function answersTo(tx: Scoped, matter?: string): Promise<string | undefined> {
  const { rows } = await tx.query<{ address: string }>(
    `select b.address from mail_boxes b where b.space_id = kete_space() and b.state = 'on'
     order by (b.address = (select f.values ->> 'box' from facts f where f.case_id = $1
       and f.name = 'message' order by f.version desc limit 1)) desc nulls last, b.created_at limit 1`,
    [matter ?? null],
  );
  return rows[0]?.address;
}

/** What Google asks before it sends anything on. Its link is shown only when it leads to Google. */
export function confirmIn({ from, subject, text }: Pick<MailCome, 'from' | 'subject' | 'text'>) {
  if (!addressOf(from).endsWith('@google.com')) return null;
  const code = /\b(\d{6,12})\b/.exec(`${subject}\n${text}`)?.[1];
  const link = (text.match(/https:\/\/[^\s<>"]+/g) ?? []).find((one) => {
    const at = URL.canParse(one) ? new URL(one) : null;
    return at && ['mail.google.com', 'mail-settings.google.com'].includes(at.host) && !at.port;
  });
  return code ? { code, link: link ?? null } : null;
}

export function createBoxes({
  db,
  work,
  mailer,
  mailIn,
}: {
  db: Database;
  work: Work;
  mailer: Mailer;
  mailIn: MailIn | undefined;
}) {
  const slow = createPace(TRIALS);
  const reader = readerOf(work);
  const one = async (tx: Scoped, id: string): Promise<Row> => {
    const { rows } = await tx.query<Row>(
      `select ${ROW} from mail_boxes where id = $1 and space_id = kete_space() for update`,
      [id],
    );
    if (!rows[0]) throw new KeteError('box_unknown', 404);
    return whole(rows[0]);
  };
  async function list(tx: Scoped): Promise<Box[]> {
    const held = new Map((await work.attributions(tx)).map((a) => [a.id, a]));
    return (await boxesIn(tx)).map(({ local, trial: _, attribution, ...box }) => {
      const step = held.get(attribution ?? '');
      const holder = step?.enabled ? step.definition.holder : undefined;
      return {
        ...box,
        to: `${local}@${mailIn?.domain ?? ''}`,
        reader: holder?.kind === 'agent' ? holder.id : null,
      };
    });
  }
  async function add(tx: Scoped, { address, via }: z.output<typeof NewBox>): Promise<string> {
    await tx.query(
      `select pg_advisory_xact_lock(hashtextextended('mail' || kete_space()::text, 4))`,
    );
    const all = await boxesIn(tx);
    const same = all.find((b) => b.address === address);
    // Begun, then left: one goes on with it.
    if (same && same.state !== 'on') {
      await tx.query('update mail_boxes set via = $2 where id = $1', [same.id, via]);
      return same.id;
    }
    if (same) throw new KeteError('box_taken', 409);
    if (all.length >= MOST) throw new KeteError('too_many_boxes', 409);
    // It reads well, and is not to be guessed.
    const word = address
      .replace(/\..*$/, '')
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 40)
      .replace(/^-+|-+$/g, '');
    const { rows } = await tx.query<{ id: string }>(
      `insert into mail_boxes (space_id, address, local, via) values (kete_space(), $1, $2, $3)
       returning id`,
      [address, `${word || 'mail'}-${randomBytes(5).toString('hex')}`, via],
    );
    return rows[0]!.id;
  }
  /** Writes to it. Coming back proves two things: that it is theirs, and that it sends on. */
  async function tryOut(space: string, id: string, locale: string): Promise<void> {
    slow(space);
    const token = randomBytes(9).toString('hex');
    const address = await inSpace(db, space, async (tx) => {
      const box = await one(tx, id);
      if (box.state === 'on') throw new KeteError('box_taken', 409);
      await tx.query(
        `update mail_boxes set trial = $2, state = 'waiting', tried_at = null where id = $1`,
        [id, token],
      );
      return box.address;
    });
    await mailer.send({ to: address, ...trialMail(locale, token), key: `trial:${token}` });
  }
  async function begin(tx: Scoped, id: string, agent: string | null, locale: string) {
    const box = await one(tx, id);
    if (box.state !== 'tried') throw new KeteError('box_not_tried', 409);
    const attribution = agent && (await reader.set(tx, box, agent, locale));
    await tx.query(
      `update mail_boxes set state = 'on', trial = null, confirm = null, attribution_id = $2
       where id = $1`,
      [id, attribution],
    );
  }
  async function change(
    tx: Scoped,
    id: string,
    given: { reader?: string | null | undefined; settings?: Settings | undefined },
    locale: string,
  ) {
    const box = await one(tx, id);
    if (box.state !== 'on') throw new KeteError('box_not_tried', 409);
    const settings = given.settings ?? box.settings;
    const now = (await list(tx)).find((b) => b.id === id)!.reader;
    const agent = given.reader === undefined ? now : given.reader;
    const next = { ...box, settings };
    const attribution = agent ? await reader.set(tx, next, agent, locale) : null;
    if (!agent && box.attribution) await reader.remove(tx, box.attribution);
    await tx.query('update mail_boxes set settings = $2, attribution_id = $3 where id = $1', [
      id,
      JSON.stringify(settings),
      attribution,
    ]);
  }
  async function remove(tx: Scoped, id: string) {
    const box = await one(tx, id);
    if (box.attribution) await reader.remove(tx, box.attribution);
    await tx.query('delete from mail_boxes where id = $1', [id]);
  }
  /** Whose address is among these. */
  async function find(to: string[]): Promise<{ space: string; box: Row } | null> {
    const names = to.flatMap((one) => {
      const [local, at] = addressOf(one).split('@');
      return local && at === mailIn?.domain ? [local] : [];
    });
    const { rows } = await inSystem(db, (tx) =>
      tx.query<Row & { space: string }>(
        `select ${ROW}, space_id as space from mail_boxes where local = any($1) limit 1`,
        [names],
      ),
    );
    if (!rows[0]) return null;
    const { space, ...box } = rows[0];
    return { space, box: whole(box) };
  }
  /** Not read yet: only what proves that it works is looked for, and nothing else is kept. */
  async function waiting(space: string, box: Row, mail: MailCome): Promise<boolean> {
    const said = `${mail.subject}\n${mail.text}\n${mail.html}`;
    const back = !!box.trial && said.includes(box.trial);
    const confirm = back ? null : confirmIn(mail);
    if (!back && !confirm) return false;
    await inSpace(db, space, (tx) =>
      back
        ? tx.query(
            `update mail_boxes set state = 'tried', tried_at = now()
             where id = $1 and state = 'waiting' and trial = $2`,
            [box.id, box.trial],
          )
        : tx.query(`update mail_boxes set confirm = $2 where id = $1 and state = 'waiting'`, [
            box.id,
            JSON.stringify(confirm),
          ]),
    );
    return true;
  }
  return { list, add, tryOut, begin, change, remove, find, waiting };
}
export type Boxes = ReturnType<typeof createBoxes>;
