import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { type Database, inSystem, KeteError, type Scoped } from '@kete/core';
import { Time } from '@kete/work';
import { z } from 'zod';
import type { Mailer } from '../../platform/mail.ts';

/** The date of the terms and privacy pages. A new one is accepted again by everyone. */
export const TERMS = '2026-12-25';
export const SESSION_DAYS = 30;

export interface Account {
  id: string;
  email: string;
  name: string;
  locale: 'fr' | 'en';
  /** The clock they live by. */
  zone: string;
  terms: boolean;
}

const Email = z.string().trim().max(254).toLowerCase().pipe(z.email());
const Locale = z.enum(['fr', 'en']);
const SignUp = z.object({
  email: Email,
  name: z.string().trim().min(1).max(80),
  password: z.string(),
  confirm: z.string(),
  terms: z.literal(true),
  locale: Locale.default('fr'),
});

export const hash = (token: string) => createHash('sha256').update(token).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((ok, ko) =>
    scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 2 ** 26 }, (e, key) =>
      e ? ko(e) : ok(key),
    ),
  );
async function seal(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`;
}
async function opens(password: string, sealed: string): Promise<boolean> {
  const [salt = '', key = ''] = sealed.split('$');
  const expected = Buffer.from(key, 'base64');
  const given = await derive(password, Buffer.from(salt, 'base64'));
  return given.length === expected.length && timingSafeEqual(given, expected);
}
/** Compared against when the address is unknown: both answers take the same time. */
const decoy = seal(newToken());

function goodPassword(password: string, confirm: string) {
  if (password.length < 10) throw new KeteError('password_too_short');
  if (password.length > 200) throw new KeteError('password_too_long');
  if (password !== confirm) throw new KeteError('passwords_differ');
}

const ACCOUNT = 'a.id, a.email, a.name, a.locale, a.zone, a.terms_version as version';
const account = ({ version, ...row }: Omit<Account, 'terms'> & { version: string }): Account => ({
  ...row,
  terms: version === TERMS,
});
type Row = Parameters<typeof account>[0];

async function openSession(tx: Scoped, id: string): Promise<string> {
  const token = newToken();
  // Old sessions go when someone signs in: no job keeps the database awake.
  await tx.query('delete from sessions where expires_at < now()');
  await tx.query(
    `insert into sessions values ($1, $2, now() + make_interval(days => ${SESSION_DAYS}))`,
    [hash(token), id],
  );
  return token;
}

/** Where Kete reads what is asked of it. */
const CONTACT = 'contact@kete.digital';

/** With `signUpFor`, the door is closed: only these addresses, and those a company invites, may enter. */
export function createAccounts(
  db: Database,
  mailer: Mailer,
  publicUrl: string,
  signUpFor: string[] = [],
) {
  const open = !signUpFor.length;
  return {
    /** Whether anyone may create an account. */
    open,

    async signUp(raw: unknown): Promise<{ token: string; account: Account }> {
      const read = SignUp.safeParse(raw);
      if (!read.success) {
        const at = String(read.error.issues[0]?.path[0]);
        throw new KeteError(at === 'terms' ? 'terms_not_accepted' : `bad_${at}`);
      }
      const form = read.data;
      goodPassword(form.password, form.confirm);
      const sealed = await seal(form.password);
      return inSystem(db, async (tx) => {
        if (!open && !signUpFor.includes(form.email)) {
          const { rowCount } = await tx.query(
            'select 1 from invitations where lower(email) = $1 and expires_at > now()',
            [form.email],
          );
          if (!rowCount) throw new KeteError('sign_up_closed', 403);
        }
        const { rows } = await tx.query<Row>(
          `insert into accounts as a (email, name, password_hash, locale, terms_version, terms_accepted_at)
           values ($1, $2, $3, $4, $5, now()) on conflict do nothing returning ${ACCOUNT}`,
          [form.email, form.name, sealed, form.locale, TERMS],
        );
        if (!rows[0]) throw new KeteError('email_taken', 409);
        return { token: await openSession(tx, rows[0].id), account: account(rows[0]) };
      });
    },

    /** An unknown address and a wrong password look alike. */
    async signIn(raw: unknown): Promise<{ token: string; account: Account }> {
      const read = z.object({ email: Email, password: z.string().max(200) }).safeParse(raw);
      const wrong = new KeteError('wrong_sign_in', 401);
      if (!read.success) throw wrong;
      const { rows } = await inSystem(db, (tx) =>
        tx.query<Row & { sealed: string }>(
          `select ${ACCOUNT}, a.password_hash as sealed from accounts a where lower(a.email) = $1`,
          [read.data.email],
        ),
      );
      const good = await opens(read.data.password, rows[0]?.sealed ?? (await decoy));
      if (!rows[0] || !good) throw wrong;
      const { id, email, name, locale, zone, version } = rows[0];
      return {
        token: await inSystem(db, (tx) => openSession(tx, id)),
        account: account({ id, email, name, locale, zone, version }),
      };
    },

    /** Asked again before what cannot be undone. */
    async isTheirs(id: string, password: unknown): Promise<void> {
      const { rows } = await inSystem(db, (tx) =>
        tx.query<{ sealed: string }>('select password_hash as sealed from accounts where id = $1', [
          id,
        ]),
      );
      const given = typeof password === 'string' ? password.slice(0, 200) : '';
      if (!rows[0] || !(await opens(given, rows[0].sealed))) throw new KeteError('wrong_password');
    },
    /** A last word, at the address that is about to be forgotten. */
    async farewell({ email, locale }: Account): Promise<void> {
      await mailer.send(
        locale === 'fr'
          ? {
              to: email,
              subject: 'Votre compte Suscito est supprimé',
              text: 'Votre compte et ce qui n’était qu’à vous sont supprimés. Si cela ne vient pas de vous, écrivez à contact@kete.digital.',
            }
          : {
              to: email,
              subject: 'Your Suscito account is deleted',
              text: 'Your account and what was yours alone are deleted. If this was not you, write to contact@kete.digital.',
            },
      );
    },

    async signOut(token: string): Promise<void> {
      await inSystem(db, (tx) =>
        tx.query('delete from sessions where token_hash = $1', [hash(token)]),
      );
    },

    async bySession(token: string): Promise<Account | null> {
      const { rows } = await inSystem(db, (tx) =>
        tx.query<Row>(
          `select ${ACCOUNT} from sessions s join accounts a on a.id = s.account_id
           where s.token_hash = $1 and s.expires_at > now()`,
          [hash(token)],
        ),
      );
      return rows[0] ? account(rows[0]) : null;
    },

    /** Someone knocks: told to Kete by e-mail, once a day for an address. Nothing of it is kept here. */
    async askIn(raw: unknown): Promise<void> {
      const read = z.object({ email: Email, locale: Locale }).safeParse(raw);
      if (!read.success) throw new KeteError('bad_email');
      const { email, locale } = read.data;
      await mailer.send({
        to: CONTACT,
        replyTo: email,
        subject: `Suscito : ${email} demande une invitation`,
        text: `${email} demande une invitation à Suscito (${publicUrl}).\nLangue : ${locale === 'fr' ? 'français' : 'anglais'}\n\nRépondre à ce message lui écrit directement.`,
        key: `invitation:${hash(email)}:${new Date().toISOString().slice(0, 10)}`,
      });
    },

    /** Answers the same whether the address is known or not. */
    async forgot(raw: unknown): Promise<void> {
      const read = z.object({ email: Email }).safeParse(raw);
      if (!read.success) return;
      const token = newToken();
      const to = await inSystem(db, async (tx) => {
        const { rows } = await tx.query<Row>(
          `select ${ACCOUNT} from accounts a where lower(a.email) = $1`,
          [read.data.email],
        );
        if (!rows[0]) return null;
        await tx.query('delete from password_resets where account_id = $1 or expires_at < now()', [
          rows[0].id,
        ]);
        await tx.query(`insert into password_resets values ($1, $2, now() + interval '1 hour')`, [
          hash(token),
          rows[0].id,
        ]);
        return rows[0];
      });
      if (!to) return;
      const link = `${publicUrl}/reset?token=${token}`;
      await mailer.send(
        to.locale === 'fr'
          ? {
              to: to.email,
              subject: 'Suscito : choisir un nouveau mot de passe',
              text: `Ce lien marche une heure, une seule fois :\n\n${link}\n\nSi la demande ne vient pas de vous, ignorez ce message : rien ne change.`,
            }
          : {
              to: to.email,
              subject: 'Suscito: choose a new password',
              text: `This link works for one hour, once:\n\n${link}\n\nIf you did not ask for it, ignore this message: nothing changes.`,
            },
      );
    },

    /** Spends the link and closes every session. */
    async reset(raw: unknown): Promise<void> {
      const read = z
        .object({ token: z.string().max(200), password: z.string(), confirm: z.string() })
        .safeParse(raw);
      if (!read.success) throw new KeteError('reset_invalid');
      goodPassword(read.data.password, read.data.confirm);
      const sealed = await seal(read.data.password);
      await inSystem(db, async (tx) => {
        const { rows } = await tx.query<{ id: string }>(
          `delete from password_resets where token_hash = $1 and expires_at > now()
           returning account_id as id`,
          [hash(read.data.token)],
        );
        if (!rows[0]) throw new KeteError('reset_invalid');
        await tx.query('update accounts set password_hash = $2 where id = $1', [
          rows[0].id,
          sealed,
        ]);
        await tx.query('delete from sessions where account_id = $1', [rows[0].id]);
      });
    },

    async acceptTerms(id: string): Promise<void> {
      await inSystem(db, (tx) =>
        tx.query(
          'update accounts set terms_version = $2, terms_accepted_at = now() where id = $1',
          [id, TERMS],
        ),
      );
    },
    async setZone(id: string, zone: unknown): Promise<void> {
      if (!Time.safeParse({ on: 'time', every: 'day', zone }).success)
        throw new KeteError('bad_request');
      await inSystem(db, (tx) =>
        tx.query('update accounts set zone = $2 where id = $1', [id, zone]),
      );
    },
    async setLocale(id: string, raw: unknown): Promise<void> {
      const locale = Locale.safeParse(raw);
      if (!locale.success) throw new KeteError('bad_locale');
      await inSystem(db, (tx) =>
        tx.query('update accounts set locale = $2 where id = $1', [id, locale.data]),
      );
    },
  };
}
export type Accounts = ReturnType<typeof createAccounts>;
