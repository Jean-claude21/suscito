// The answers a person may give, and what each needs.
import { Button, Markdown, tell } from '@kete/ui';
import type { Values } from '@kete/base';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ApiError, type AskJ, call, useDo } from '../../shared/api.ts';
import { has, t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { Input } from '../base/index.ts';
import { type Answer, type Body, type Do, isTool } from './body.ts';
import { Content, With } from './content.tsx';
import { PieceAsked } from './piece.tsx';
import { hasProse, toolValues } from './moved.ts';
import { Wish } from './wish.tsx';

/** What may be done instead, as this application calls it. */
const otherName = (name: string) => {
  const key = `other_${name}`;
  return has(key) ? t(key) : name;
};

/** Whether it holds a text one may want shorter, or said otherwise. */
const proseOf = (body: Body) => hasProse(isTool(body) ? toolValues(body.values) : body.values);

export function Decide({ ask }: { ask: AskJ }) {
  const body = ask.body as Body;
  // Someone who holds the work fills it at once; what an agent prepared is read first.
  const byHand = ask.kind === 'result' && !ask.agent && !body.step;
  const [values, setValues] = useState<Values>(body.values ?? {});
  const [editing, edit] = useState(byHand);
  const [wishing, wish] = useState(false);
  /** One came back from the question: to where it was asked from. */
  const back = useRef(false);
  const { who } = useTeam();
  const agent = who(ask.agent)?.name;
  /** An agent can take it up again. */
  const again = !!ask.run && !!agent && ['action', 'change', 'result'].includes(ask.kind);
  /** What leaves for a service, or changes the base, is not written here by hand. */
  const byMe = ask.kind !== 'change' && !isTool(body);
  const [text, setText] = useState('');
  const answer = useDo<Answer>((path, given) => call('POST', `${path}/requests/${ask.id}`, given), {
    then: ['requests', 'request', 'case', 'cases', 'models', 'records', 'record', 'changes'],
  });
  const send = (what: Do, more: Omit<Answer, 'do' | 'values'> & { values?: object } = {}) =>
    answer.mutate({ do: what, ...more } as Answer, {
      onSuccess: () => {
        if (what === 'refuse' && more.text) return tell(t('did_ask_change', { who: agent ?? '' }));
        const key = `did_${more.other ?? what}`;
        tell(has(key) ? t(key) : t('did_accept'));
      },
      onError: (e) => e instanceof ApiError && e.code === 'bad_values' && edit(true),
    });
  const corrected = () => {
    if (!editing) return {};
    // A field emptied by hand is emptied, not left as it was proposed.
    const given: Record<string, unknown> = { ...values };
    for (const key of Object.keys(body.values ?? {})) given[key] ??= null;
    return { values: given };
  };
  const accept = (e?: FormEvent) => {
    e?.preventDefault();
    if (body.just) send('other', { other: body.just, ...corrected() });
    else send('accept', corrected());
  };
  const busy = answer.isPending;
  const fields = useRef<HTMLFormElement>(null);
  // Whoever chose to write it finds themselves in it.
  useEffect(() => {
    if (editing && !byHand) fields.current?.querySelector<HTMLElement>('.inp, input')?.focus();
  }, [editing, byHand]);
  const leave = () => {
    edit(false);
    setValues(body.values ?? {});
  };
  const mail = body.action === 'send_message';

  const form = (
    <form className="ed" ref={fields} onSubmit={accept} id={`f-${ask.id}`}>
      {byHand && body.purpose && <Markdown text={body.purpose} hand />}
      {(body.fields ?? [])
        .filter((f) => !(mail && f.kind === 'file'))
        .map((f) => (
          <Input
            key={f.key}
            field={f}
            own={ask.kind === 'action'}
            value={values[f.key]}
            onChange={(v) => {
              const next = { ...values };
              if (v === undefined) delete next[f.key];
              else next[f.key] = v;
              setValues(next);
            }}
          />
        ))}
      {mail && <With values={values} fields={body.fields} />}
    </form>
  );

  if (ask.kind === 'question' && body.piece)
    return (
      <PieceAsked
        id={ask.id}
        piece={body.piece}
        busy={busy}
        onSend={(given) => send('reply', given)}
      />
    );
  if (ask.kind === 'question')
    return (
      <form
        className="ed"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send('reply', { text });
        }}
      >
        {!!body.options?.length && (
          <div className="row">
            {body.options.map((o) => (
              <Button key={o} busy={busy} onClick={() => send('reply', { text: o })}>
                {o}
              </Button>
            ))}
          </div>
        )}
        <textarea
          className="inp"
          rows={2}
          aria-label={t('your_answer')}
          placeholder={t('your_answer')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="row">
          <Button type="submit" kind="pri" busy={busy} disabled={!text.trim()}>
            {t('answer')}
          </Button>
        </div>
      </form>
    );

  if (wishing)
    return (
      <>
        <Content ask={ask} />
        <Wish
          label={
            ask.kind === 'trouble' ? t('what_to_change') : t('what_changes', { who: agent ?? '' })
          }
          button={t(ask.kind === 'trouble' ? 'try_again' : 'ask_for_it')}
          ready={ask.kind !== 'trouble' && proseOf(body)}
          busy={busy}
          onAsk={(words) => send(ask.kind === 'trouble' ? 'retry' : 'refuse', { text: words })}
          onCancel={() => {
            wish(false);
            back.current = true;
          }}
          onMyself={
            ask.kind !== 'trouble' && byMe
              ? () => {
                  wish(false);
                  edit(true);
                }
              : undefined
          }
        />
      </>
    );

  const onAction = !!ask.action && ask.kind === 'trouble';
  return (
    <>
      {editing ? form : <Content ask={ask} />}
      <div className="row">
        {ask.kind === 'trouble' ? (
          onAction ? (
            <>
              <Button kind="pri" busy={busy} onClick={() => send('retry')}>
                {t(isTool(body) ? 'do_again' : 'send_again')}
              </Button>
              <Button busy={busy} onClick={() => send('accept')}>
                {t(isTool(body) ? 'its_done' : 'it_left')}
              </Button>
              <Button kind="gh" busy={busy} onClick={() => send('skip')}>
                {t('leave_it')}
              </Button>
            </>
          ) : editing ? (
            <>
              <Button type="submit" form={`f-${ask.id}`} kind="pri" busy={busy}>
                {t('its_done')}
              </Button>
              <Button kind="gh" onClick={leave}>
                {t('cancel')}
              </Button>
            </>
          ) : (
            <>
              <Button kind="pri" busy={busy} onClick={() => send('retry')}>
                {t('try_again')}
              </Button>
              {!!agent && <Button onClick={() => wish(true)}>{t('retry_with')}</Button>}
              {!!body.fields?.length && (
                <Button onClick={() => edit(true)}>{t('do_it_myself')}</Button>
              )}
              <Button kind="gh" busy={busy} onClick={() => send('skip')}>
                {t('skip_step')}
              </Button>
            </>
          )
        ) : (
          <>
            {editing ? (
              <Button type="submit" form={`f-${ask.id}`} kind="pri" busy={busy}>
                {body.just
                  ? otherName(body.just)
                  : byHand
                    ? t('its_done')
                    : mail
                      ? t('send_this')
                      : t('accept_this')}
              </Button>
            ) : (
              <Button kind="pri" busy={busy} onClick={() => accept()}>
                {body.just
                  ? otherName(body.just)
                  : t(mail ? 'send' : body.step ? 'do_it' : 'accept')}
              </Button>
            )}
            {again && !editing && (
              <Button autoFocus={back.current} onClick={() => wish(true)}>
                {t('change_this')}
              </Button>
            )}
            {(body.just ? [] : body.others)?.map((other) => (
              <Button
                key={other}
                busy={busy}
                onClick={() => send('other', { other, ...corrected() })}
              >
                {otherName(other)}
              </Button>
            ))}
            {!again && byMe && !byHand && !editing && !!body.fields?.length && (
              <Button onClick={() => edit(true)}>{t('correct_myself')}</Button>
            )}
            {editing && !byHand && (
              <Button kind="gh" onClick={leave}>
                {t('cancel')}
              </Button>
            )}
            {(['action', 'change'].includes(ask.kind) || body.step) && !editing && (
              <Button kind="gh" busy={busy} onClick={() => send('refuse')}>
                {t(mail ? 'do_not_send' : body.step ? 'do_not_do' : 'refuse')}
              </Button>
            )}
          </>
        )}
      </div>
    </>
  );
}
