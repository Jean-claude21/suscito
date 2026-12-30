// From an e-mail to a message: what it says, what it carries, and what is no one's word.
import { FILE_SIZE } from '@kete/files';
import { convert } from 'html-to-text';
import { createHash } from 'node:crypto';
import type { MailCome } from '../../platform/mail-in.ts';
import type { Incoming, Machine } from './receive.ts';

const MOST = 20;
/** Together, what one e-mail may bring. */
const ROOM = 40 * 2 ** 20;
const LONG = 20_000;

/** Written by a machine that answers machines: two of them would never stop. */
const isAutomatic = ({ headers, from }: MailCome) =>
  !/^(no)?$/i.test((headers['auto-submitted'] ?? '').trim()) ||
  'x-autoreply' in headers ||
  /^auto_reply$/i.test((headers.precedence ?? '').trim()) ||
  /(^|<)(mailer-daemon|postmaster)@/i.test(from);
/** Sent to many at once, by those who say so themselves. */
const isAd = ({ headers }: MailCome) =>
  'list-unsubscribe' in headers || /^(bulk|list|junk)$/i.test((headers.precedence ?? '').trim());
/** What the message says of itself, without anyone reading it. */
export const machineOf = (mail: MailCome): Machine | undefined =>
  isAutomatic(mail) ? 'automatic' : isAd(mail) ? 'ad' : undefined;

export const textOf = ({ text, html }: Pick<MailCome, 'text' | 'html'>) =>
  (
    text.trim() ||
    convert(html.slice(0, 500_000), {
      wordwrap: false,
      limits: { maxInputLength: 500_000 },
      selectors: [
        { selector: 'img', format: 'skip' },
        { selector: 'a', options: { hideLinkHrefIfSameAsText: true, noAnchorUrl: true } },
      ],
    })
  )
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** What was quoted at the end, and the line that announces it, whatever its language. */
export function withoutQuoted(text: string): string {
  const lines = text.split('\n');
  let end = lines.length;
  while (end > 0 && /^\s*(>.*)?$/.test(lines[end - 1]!)) end--;
  if (!lines.slice(end).some((l) => /^\s*>/.test(l))) return text;
  // « On Monday, Claire wrote: », on a line of its own, or cut in two or three.
  let top = end;
  while (top > 0 && lines[top - 1]!.trim()) top--;
  const intro = lines.slice(top, end);
  if (intro.length <= 3 && /:\s*$/.test(intro.at(-1) ?? '') && /@|\d/.test(intro.join(' ')))
    end = top;
  return lines.slice(0, end).join('\n').trim() || text;
}

/** The same one twice has the same id, however long the sender made it. */
const onceOf = (id: string) => `mail:${createHash('sha256').update(id).digest('hex').slice(0, 40)}`;

export async function fromMail(mail: MailCome): Promise<{
  message: typeof Incoming._zod.output;
  files: { name: string; bytes: Uint8Array }[];
}> {
  const files: { name: string; bytes: Uint8Array }[] = [];
  const left: string[] = [];
  let room = ROOM;
  for (const f of mail.files) {
    const fits = files.length < MOST && f.size <= Math.min(FILE_SIZE, room);
    const bytes = fits ? await f.bytes() : undefined;
    if (!bytes?.length || bytes.length > Math.min(FILE_SIZE, room)) left.push(f.name.slice(0, 200));
    else {
      room -= bytes.length;
      files.push({ name: f.name, bytes });
    }
  }
  const subject = mail.subject.trim().slice(0, 500);
  const text = textOf(mail).slice(0, LONG);
  return {
    message: {
      id: onceOf(mail.id),
      from: mail.from.trim().slice(0, 300),
      subject,
      // Only a file, or only a subject: that is still a message.
      text: text || subject || files[0]?.name || '…',
      ...(left.length ? { left: left.slice(0, MOST) } : {}),
    },
    files,
  };
}
