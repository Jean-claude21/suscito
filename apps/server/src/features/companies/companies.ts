import type { Access } from '@kete/base';
import { type Database, inSystem, KeteError } from '@kete/core';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { type Account, hash, newToken } from '../accounts/index.ts';
import type { Mailer } from '../../platform/mail.ts';

export const Role = z.enum(['admin', 'member', 'reader']);
export type Role = z.infer<typeof Role>;

/** What each role may do in the base. */
export const ACCESS: Record<Role, Access> = {
  admin: { level: 'manage' },
  member: { level: 'write' },
  reader: { level: 'read' },
};

const Name = z.string().trim().min(1).max(80);

export function createCompanies(db: Database, mailer: Mailer, publicUrl: string, domain?: string) {
  const members = async (company: string) => {
    const { rows } = await inSystem(db, (tx) =>
      tx.query<{ id: string; name: string; email: string; role: Role; replacedBy: string | null }>(
        `select a.id, a.name, a.email, m.role, m.replaced_by as "replacedBy"
         from members m join accounts a on a.id = m.account_id
         where m.company_id = $1 order by m.joined_at`,
        [company],
      ),
    );
    return rows;
  };
  /** A company always keeps someone who can manage it. */
  const LAST = `not exists (select 1 from members o where o.company_id = m.company_id
    and o.role = 'admin' and o.account_id <> m.account_id)`;

  return {
    members,
    /** People are known to the company only: those named among these are in it. */
    async present(company: string, who: { kind: string; id: string }[]): Promise<void> {
      const named = who.filter((m) => m.kind === 'person');
      if (!named.length) return;
      const there = new Set((await members(company)).map((m) => m.id));
      if (named.some((m) => !there.has(m.id))) throw new KeteError('bad_holder', 400);
    },

    async create(owner: Account, raw: unknown): Promise<{ id: string; name: string }> {
      const name = Name.safeParse(raw);
      if (!name.success) throw new KeteError('bad_name');
      return inSystem(db, async (tx) => {
        const { rows } = await tx.query<{ id: string; name: string }>(
          'insert into companies (name) values ($1) returning id, name',
          [name.data],
        );
        await tx.query(`insert into members values ($1, $2, 'admin')`, [rows[0]!.id, owner.id]);
        return rows[0]!;
      });
    },

    async of(account: string): Promise<{ id: string; name: string; role: Role }[]> {
      const { rows } = await inSystem(db, (tx) =>
        tx.query<{ id: string; name: string; role: Role }>(
          `select c.id, c.name, m.role from members m join companies c on c.id = m.company_id
           where m.account_id = $1 order by m.joined_at`,
          [account],
        ),
      );
      return rows;
    },

    /** The door of a space: whoever is not a member learns nothing, not even that it exists. */
    async role(company: string, account: string): Promise<Role> {
      if (!z.uuid().safeParse(company).success) throw new KeteError('company_unknown', 404);
      const { rows } = await inSystem(db, (tx) =>
        tx.query<{ role: Role }>(
          'select role from members where company_id = $1 and account_id = $2',
          [company, account],
        ),
      );
      if (!rows[0]) throw new KeteError('company_unknown', 404);
      return rows[0].role;
    },

    async invite(company: string, by: Account, raw: unknown): Promise<string> {
      const read = z.object({ email: z.email().max(254).toLowerCase(), role: Role }).safeParse(raw);
      if (!read.success) throw new KeteError('bad_email');
      const token = newToken();
      const { rows } = await inSystem(db, async (tx) => {
        await tx.query(
          'delete from invitations where company_id = $1 and (email = $2 or expires_at < now())',
          [company, read.data.email],
        );
        await tx.query(
          `insert into invitations values ($1, $2, $3, $4, now() + interval '7 days')`,
          [hash(token), company, read.data.email, read.data.role],
        );
        return tx.query<{ name: string }>('select name from companies where id = $1', [company]);
      });
      const link = `${publicUrl}/join?token=${token}`;
      const { name } = rows[0]!;
      await mailer.send(
        by.locale === 'fr'
          ? {
              to: read.data.email,
              subject: `${by.name} vous invite dans ${name}`,
              text: `${by.name} vous invite à rejoindre ${name} sur Suscito. Ce lien marche sept jours :\n\n${link}`,
            }
          : {
              to: read.data.email,
              subject: `${by.name} invites you to ${name}`,
              text: `${by.name} invites you to join ${name} on Suscito. This link works for seven days:\n\n${link}`,
            },
      );
      return link;
    },

    /** Only the invited address may use the link: a forwarded one opens nothing. */
    async join(account: Account, token: unknown): Promise<string> {
      return inSystem(db, async (tx) => {
        const { rows } = await tx.query<{ company: string; role: Role }>(
          `delete from invitations where token_hash = $1 and email = lower($2) and expires_at > now()
           returning company_id as company, role`,
          [hash(String(token)), account.email],
        );
        if (!rows[0]) throw new KeteError('invitation_invalid', 404);
        await tx.query('insert into members values ($1, $2, $3) on conflict do nothing', [
          rows[0].company,
          account.id,
          rows[0].role,
        ]);
        return rows[0].company;
      });
    },

    async setMember(company: string, account: string, raw: unknown): Promise<void> {
      const read = z
        .object({ role: Role.optional(), replacedBy: z.uuid().nullable().optional() })
        .safeParse(raw);
      if (!read.success) throw new KeteError('bad_request');
      const { role, replacedBy } = read.data;
      await inSystem(db, async (tx) => {
        await tx.query('select 1 from companies where id = $1 for update', [company]);
        if (role && role !== 'admin') {
          const alone = await tx.query(
            `select 1 from members m where company_id = $1 and account_id = $2 and role = 'admin' and ${LAST}`,
            [company, account],
          );
          if (alone.rowCount) throw new KeteError('last_admin', 409);
        }
        if (role)
          await tx.query('update members set role = $3 where company_id = $1 and account_id = $2', [
            company,
            account,
            role,
          ]);
        if (replacedBy !== undefined) {
          const done = await tx.query(
            `update members set replaced_by = $3 where company_id = $1 and account_id = $2
               and ($3::uuid is null or ($3 <> account_id and exists (select 1 from members o
                 where o.company_id = $1 and o.account_id = $3 and o.role <> 'reader')))`,
            [company, account, replacedBy],
          );
          if (!done.rowCount) throw new KeteError('bad_replacement', 409);
        }
      });
    },

    async remove(company: string, account: string): Promise<void> {
      await inSystem(db, async (tx) => {
        await tx.query('select 1 from companies where id = $1 for update', [company]);
        const done = await tx.query(
          `delete from members m where company_id = $1 and account_id = $2
             and not (role = 'admin' and ${LAST})`,
          [company, account],
        );
        if (!done.rowCount) throw new KeteError('last_admin', 409);
      });
    },

    /** A new address for messages; the previous one stops working. */
    async openDoor(company: string): Promise<string> {
      const token = newToken();
      await inSystem(db, (tx) =>
        tx.query('update companies set door_hash = $2 where id = $1', [company, hash(token)]),
      );
      return `${publicUrl}/in/${token}`;
    },
    /** The address people write to; null when there is none, or nothing receives. */
    async mailOf(company: string): Promise<string | null> {
      if (!domain) return null;
      const { rows } = await inSystem(db, (tx) =>
        tx.query<{ box: string | null }>('select mail_box as box from companies where id = $1', [
          company,
        ]),
      );
      return rows[0]?.box ? `${rows[0].box}@${domain}` : null;
    },
    /** A new one; the one before stops working. It reads well, and is not to be guessed. */
    async openMail(company: string): Promise<string> {
      const box = await inSystem(db, async (tx) => {
        const { rows } = await tx.query<{ name: string }>(
          'select name from companies where id = $1',
          [company],
        );
        const word = rows[0]!.name
          .normalize('NFKD')
          .toLowerCase()
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .slice(0, 24)
          .replace(/^-+|-+$/g, '');
        const made = `${word || 'mail'}-${randomBytes(5).toString('hex')}`;
        await tx.query('update companies set mail_box = $2 where id = $1', [company, made]);
        return made;
      });
      return `${box}@${domain}`;
    },
    async closeMail(company: string): Promise<void> {
      await inSystem(db, (tx) =>
        tx.query('update companies set mail_box = null where id = $1', [company]),
      );
    },
    /** Whose address is among these. */
    async byMail(to: string[]): Promise<string | null> {
      const boxes = to.flatMap((one) => {
        const [, box, at] = /([^\s<>@]+)@([^\s<>@]+)>?\s*$/.exec(one.toLowerCase()) ?? [];
        return box && at === domain ? [box] : [];
      });
      const { rows } = await inSystem(db, (tx) =>
        tx.query<{ id: string }>('select id from companies where mail_box = any($1) limit 1', [
          boxes,
        ]),
      );
      return rows[0]?.id ?? null;
    },
    async byDoor(token: string): Promise<string> {
      const { rows } = await inSystem(db, (tx) =>
        tx.query<{ id: string }>('select id from companies where door_hash = $1', [hash(token)]),
      );
      if (!rows[0]) throw new KeteError('not_found', 404);
      return rows[0].id;
    },
  };
}
export type Companies = ReturnType<typeof createCompanies>;
