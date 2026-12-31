// Where e-mail comes in. A service receives it, tells us, and is asked for what it holds.
import { KeteError } from '@kete/core';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export interface MailFile {
  name: string;
  size: number;
  /** Read only when it is kept. */
  bytes(): Promise<Uint8Array>;
}
export interface MailCome {
  /** The sender's own id for it. */
  id: string;
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
  /** By name, in small letters. */
  headers: Record<string, string>;
  files: MailFile[];
}
export interface MailIn {
  /** What stands after the @ of the addresses. */
  domain: string;
  /** To whom it is, once it is proven that the service says so. Null when it tells something else. */
  told(headers: Headers, body: string): { to: string[]; read(): Promise<MailCome> } | null;
}

const LATE = 5 * 60;
const Told = z.object({
  type: z.string(),
  data: z
    .object({
      email_id: z.string().max(100),
      to: z.array(z.string()).default([]),
      // Sent on by another mailbox, it keeps in `to` the address it was first written to.
      received_for: z.array(z.string()).nullish(),
    })
    .optional()
    .catch(undefined),
});
const Text = z
  .string()
  .nullish()
  .transform((v) => v ?? '');
const Whole = z.object({
  message_id: Text,
  from: z.string(),
  subject: Text,
  text: Text,
  html: Text,
  headers: z.record(z.string(), z.unknown()).nullish(),
  attachments: z.array(z.unknown()).nullish(),
});
const Listed = z.object({
  data: z.array(
    z.object({
      filename: z.string().nullish(),
      size: z.number().nullish(),
      download_url: z.url(),
    }),
  ),
});

/** Signed over its id, its hour and its body (the Standard Webhooks way). */
export function isSigned(secret: string, headers: Headers, body: string, now = Date.now()) {
  const [id, at, given] = ['svix-id', 'svix-timestamp', 'svix-signature'].map((h) =>
    headers.get(h),
  );
  if (!id || !at || !given || !(Math.abs(now / 1000 - Number(at)) <= LATE)) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const own = createHmac('sha256', key).update(`${id}.${at}.${body}`).digest();
  return given.split(' ').some((one) => {
    const theirs = Buffer.from(one.replace(/^v1,/, ''), 'base64');
    return one.startsWith('v1,') && theirs.length === own.length && timingSafeEqual(theirs, own);
  });
}

export function httpMailIn(
  { domain, secret, key }: { domain: string; secret: string; key: string },
  call: typeof fetch = fetch,
): MailIn {
  const ask = async (path: string) => {
    const answer = await call(`https://api.resend.com/emails/receiving/${path}`, {
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!answer.ok) throw new Error(`mail in ${answer.status}`);
    return answer.json() as Promise<unknown>;
  };
  return {
    domain,
    told(headers, body) {
      if (!isSigned(secret, headers, body)) throw new KeteError('not_found', 404);
      const { type, data } = Told.parse(JSON.parse(body));
      if (type !== 'email.received' || !data) return null;
      const to = [...(data.received_for ?? []), ...data.to];
      return {
        to,
        async read() {
          const at = encodeURIComponent(data.email_id);
          const mail = Whole.parse(await ask(at));
          const files = mail.attachments?.length
            ? Listed.parse(await ask(`${at}/attachments`)).data
            : [];
          return {
            id: mail.message_id || data.email_id,
            from: mail.from,
            to,
            subject: mail.subject,
            text: mail.text,
            html: mail.html,
            headers: Object.fromEntries(
              Object.entries(mail.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]),
            ),
            files: files.map((f) => ({
              name: f.filename || 'file',
              size: f.size ?? 0,
              async bytes() {
                const got = await call(f.download_url, { signal: AbortSignal.timeout(60_000) });
                if (!got.ok) throw new Error(`mail file ${got.status}`);
                return new Uint8Array(await got.arrayBuffer());
              },
            })),
          };
        },
      };
    },
  };
}
