export interface Mail {
  to: string;
  subject: string;
  text: string;
  /** Where an answer goes, when it is not where it came from. */
  replyTo?: string;
  /** The same key never sends twice, on services that support it. */
  key?: string;
}
export interface Mailer {
  send(mail: Mail): Promise<void>;
}
/** The service answered no: the message did not leave. Any other error leaves a doubt. */
export class NotSent extends Error {}

export function httpMailer(key: string, from: string, call: typeof fetch = fetch): Mailer {
  return {
    async send(mail) {
      const answer = await call('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${key}`,
          'content-type': 'application/json',
          ...(mail.key ? { 'idempotency-key': mail.key } : {}),
        },
        body: JSON.stringify({
          from,
          to: [mail.to],
          subject: mail.subject,
          text: mail.text,
          ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (answer.status >= 400 && answer.status < 500) throw new NotSent(`mail ${answer.status}`);
      if (!answer.ok) throw new Error(`mail ${answer.status}`);
    },
  };
}

/** Without a mail service, nothing leaves: messages stay here, to be read in development. */
export function localMailer(told: (mail: Mail) => void = () => {}): Mailer & { sent: Mail[] } {
  const sent: Mail[] = [];
  return {
    sent,
    async send(mail) {
      sent.push(mail);
      told(mail);
    },
  };
}
