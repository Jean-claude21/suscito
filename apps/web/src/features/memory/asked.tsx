import { Button, Icon, Seg, tell } from '@kete/ui';
import { type FormEvent, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { type AskJ, call, useCompany, useDo } from '../../shared/api.ts';
import { useTeam } from '../../shared/team.tsx';

interface Body {
  title: string;
  because: string;
  for: 'me' | 'everyone';
  before?: string;
  outside?: boolean;
}
export const lessonTitle = (ask: AskJ) =>
  t((ask.body as unknown as Body).before ? 'ask_lesson_again' : 'ask_lesson');

/** Where a proposal comes from, and what it takes the place of. */
function Around({ body }: { body: Body }) {
  return (
    <>
      {body.before && (
        <p className="tx">
          {t('instead_of')} <s>{body.before}</s>
        </p>
      )}
      {body.because && <p className="tx">{t('lesson_because', { why: body.because })}</p>}
      {body.outside && (
        <p className="warn">
          <Icon name="alert" size={14} /> {t('lesson_outside')}
        </p>
      )}
    </>
  );
}

/** What an agent would keep, for who only reads it. */
export function LessonContent({ ask }: { ask: AskJ }) {
  const body = ask.body as unknown as Body;
  return (
    <>
      <p className="asis">{body.title}</p>
      <Around body={body} />
    </>
  );
}

/** What an agent would keep: a person makes the sentence theirs, or declines. */
export function LessonAsked({ ask }: { ask: AskJ }) {
  const body = ask.body as unknown as Body;
  const { mayManage } = useCompany();
  const { who } = useTeam();
  const [text, setText] = useState(body.title);
  const [whose, setWhose] = useState(body.for);
  const answer = useDo<object>((path, given) => call('POST', `${path}/requests/${ask.id}`, given), {
    then: ['requests', 'request', 'case', 'lessons'],
  });
  const send = (given: object, said: 'did_keep' | 'did_not_keep') =>
    answer.mutate(given, { onSuccess: () => tell(t(said)) });
  const keep = (e: FormEvent) => {
    e.preventDefault();
    send({ do: 'accept', values: { text, for: whose } }, 'did_keep');
  };
  const mine = whose === 'everyone' && !mayManage;
  return (
    <form className="ed" onSubmit={keep}>
      <textarea
        className="inp"
        rows={2}
        maxLength={500}
        required
        aria-label={t('lesson')}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Around body={body} />
      {mayManage && <Whose name={who(ask.agent)?.name} value={whose} onChange={setWhose} />}
      {mine && <p className="tx">{t('lesson_manager')}</p>}
      <div className="row">
        <Button type="submit" kind="pri" busy={answer.isPending} disabled={!text.trim() || mine}>
          {t('keep_it')}
        </Button>
        <Button
          kind="gh"
          busy={answer.isPending}
          onClick={() => send({ do: 'refuse' }, 'did_not_keep')}
        >
          {t('do_not_keep')}
        </Button>
      </div>
    </form>
  );
}

/** For one agent, or for all of them. */
export const Whose = ({
  name,
  value,
  onChange,
}: {
  name: string | undefined;
  value: 'me' | 'everyone';
  onChange(whose: 'me' | 'everyone'): void;
}) => (
  <Seg
    name={t('lesson_for')}
    value={value}
    onChange={onChange}
    options={[
      ['me', t('only_agent', { name: name ?? t('someone_gone') })],
      ['everyone', t('every_agent')],
    ]}
  />
);
