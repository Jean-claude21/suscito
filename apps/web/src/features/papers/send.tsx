import { Button, Dialog, Field, FormError, Icon } from '@kete/ui';
import { type FormEvent, useState } from 'react';
import { ApiError, call, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import type { MadeJ, SentJ } from './api.ts';

/** The e-mail it leaves with: proposed, and read before it goes. */
export function Sending({
  record,
  made,
  onSent,
  onClose,
}: {
  record: string;
  made: MadeJ;
  onSent(to: string): void;
  onClose(): void;
}) {
  const [to, setTo] = useState(made.email ?? '');
  const [subject, setSubject] = useState(made.subject);
  const [text, setText] = useState(made.text);
  // One window sends one e-mail, however many times one presses.
  const [id, another] = useState(() => crypto.randomUUID());
  const send = useDo<void, { state: SentJ['state'] }>(
    (path) => call('POST', `${path}/records/${record}/paper/send`, { id, to, subject, text }),
    { then: ['paper'], quiet: true },
  );
  const unsure = send.data?.state === 'unsure';
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send.mutate(undefined, {
      onSuccess: ({ state }) => state !== 'unsure' && onSent(to),
      // It surely did not leave: the next try is another one. Cut off, it is the same.
      onError: (error) =>
        error instanceof ApiError && error.code === 'mail_refused' && another(crypto.randomUUID()),
    });
  };
  return (
    <Dialog title={t('paper_send')} onClose={onClose}>
      <form className="ed" onSubmit={submit}>
        <Field label={t('paper_to')} help={!made.email && t('paper_no_email')}>
          <input
            className="inp"
            type="email"
            required
            maxLength={200}
            autoComplete="off"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
        <Field label={t('mail_subject')}>
          <input
            className="inp"
            required
            maxLength={300}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </Field>
        <Field label={t('mail_text')}>
          <textarea
            className="inp"
            required
            rows={8}
            maxLength={20_000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <p className="with2">
          <Icon name="clip" size={15} />
          <span>{made.name}</span>
        </p>
        <p className="tx">{t('paper_answers', { to: made.answers })}</p>
        <FormError error={send.error} />
        {unsure && (
          <p className="bad" role="alert">
            {t('paper_state_unsure')}
          </p>
        )}
        <div className="row">
          <Button type="submit" kind="pri" icon="send" busy={send.isPending} disabled={unsure}>
            {t('send')}
          </Button>
          <Button kind="gh" onClick={onClose}>
            {t(unsure ? 'close' : 'cancel')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
