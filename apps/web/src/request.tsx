import type { Effect, Field, Value, Values } from '@kete/base';
import { Link } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { ApiError, type AskJ, call, type Json, useCompany, useDo, useModels } from './api.ts';
import { fullDate, has, t, when } from './i18n/index.ts';
import { actionName, Face, useTeam } from './team.tsx';
import { Icon } from './ui/icons.tsx';
import { Button } from './ui/kit.tsx';
import { tell } from './ui/toast.tsx';
import { Input, Shown, ValueList } from './ui/values.tsx';

type Do = 'accept' | 'refuse' | 'reply' | 'retry' | 'skip';
interface Body {
  title?: string;
  purpose?: string;
  action?: string;
  problem?: string;
  detail?: string;
  options?: string[];
  fields?: Field[];
  values?: Values;
  effects?: Json<Effect>[];
}

/** What is asked, in one line. */
export function requestTitle(ask: AskJ): string {
  const { title = '', action, values, problem } = ask.body as Body;
  switch (ask.kind) {
    case 'action':
      return action === 'send_message'
        ? t('ask_send', { to: String(values?.to ?? '') })
        : t('ask_action', { what: actionName(action ?? title) });
    case 'question':
      return title;
    case 'result':
      return ask.agent ? t('ask_result', { what: title }) : title;
    case 'change':
      return t('ask_change');
    case 'trouble':
      return problem === 'action_unsure'
        ? t('ask_unsure')
        : problem === 'action_failed'
          ? t('ask_failed')
          : t('ask_trouble', { what: title });
  }
}

/** One thing a person decides. Everything needed to decide is in it. */
export function RequestCard({
  ask,
  open,
  onToggle,
  inCase,
}: {
  ask: AskJ;
  open: boolean;
  onToggle?: () => void;
  inCase?: boolean;
}) {
  const { id: company, me, mayManage, mayWork } = useCompany();
  const { who } = useTeam();
  const agent = who(ask.agent);
  const mine = ask.person === me.id;
  const may = mayWork && (mine || mayManage);
  const title = requestTitle(ask);
  const from = [agent?.name, ask.attribution ?? (inCase ? null : ask.caseTitle)]
    .filter(Boolean)
    .join(' · ');
  const top = (
    <>
      <Face who={agent ?? who(ask.person)} size={34} />
      <span>
        <b>{title}</b>
        <i>{from}</i>
      </span>
      <time dateTime={ask.at} title={fullDate(ask.at)}>
        {when(ask.at)}
      </time>
    </>
  );
  return (
    <article className={`dc ${open ? 'open' : ''}`} aria-label={title}>
      {onToggle ? (
        <button type="button" className="dh" aria-expanded={open} onClick={onToggle}>
          {top}
        </button>
      ) : (
        <div className="dh">{top}</div>
      )}
      {open && (
        <div className="db">
          {ask.state !== 'open' ? (
            <p className="tx">{t(ask.state === 'withdrawn' ? 'ask_withdrawn' : 'ask_answered')}</p>
          ) : may ? (
            <Decide key={ask.id} ask={ask} />
          ) : (
            <>
              <Content ask={ask} />
              <p className="tx">{t('ask_waits', { who: who(ask.person)?.name ?? '' })}</p>
            </>
          )}
          {!inCase && ask.case && (
            <Link className="lnk" to="/c/$company/cases/$case" params={{ company, case: ask.case }}>
              {t('see_case', { title: ask.caseTitle ?? '' })}
            </Link>
          )}
        </div>
      )}
    </article>
  );
}

function Content({ ask }: { ask: AskJ }) {
  const body = ask.body as Body;
  if (ask.kind === 'change')
    return <Effects effects={body.effects ?? []} reason={body.title ?? ''} />;
  if (ask.kind === 'trouble') return <Trouble body={body} />;
  if (ask.kind === 'action' && body.action === 'send_message')
    return <Mail values={body.values ?? {}} />;
  return (
    <>
      {body.purpose && <p>{body.purpose}</p>}
      {body.values && (
        <ValueList fields={body.fields ?? []} values={body.values} own={ask.kind === 'action'} />
      )}
    </>
  );
}

const Mail = ({ values }: { values: Values }) => (
  <div className="mail">
    <p>
      <b>{String(values.subject ?? '')}</b>
    </p>
    <p className="said">{String(values.text ?? '')}</p>
  </div>
);

function Trouble({ body }: { body: Body }) {
  const key = `problem_${body.problem}`;
  return (
    <>
      <p>{t(has(key) ? key : 'problem_agent_error')}</p>
      {body.values && <Mail values={body.values} />}
      {body.detail && (
        <details>
          <summary>{t('technical_detail')}</summary>
          <pre>{body.detail}</pre>
        </details>
      )}
    </>
  );
}

/** What a change does to the base, field by field. */
export function Effects({ effects, reason }: { effects: Json<Effect>[]; reason?: string }) {
  const { data: models } = useModels();
  return (
    <>
      {reason && <p>{reason}</p>}
      {effects.map((e, i) => {
        if (e.on === 'model') {
          const state = e.after ?? e.before;
          const old = new Set(e.before?.fields.filter((f) => !f.archived).map((f) => f.key));
          const now = new Set(e.after?.fields.filter((f) => !f.archived).map((f) => f.key));
          const added = e.after?.fields.filter((f) => !f.archived && !old.has(f.key)) ?? [];
          const gone = e.after
            ? (e.before?.fields.filter((f) => !f.archived && !now.has(f.key)) ?? [])
            : [];
          return (
            <div key={i} className="fx1">
              <h4>
                {t(!e.before ? 'model_made' : !e.after ? 'model_gone' : 'model_changed', {
                  name: state?.name ?? '',
                })}
              </h4>
              {added.length > 0 && (
                <p>{t('fields_added', { list: added.map((f) => f.label).join(', ') })}</p>
              )}
              {gone.length > 0 && (
                <p>{t('fields_gone', { list: gone.map((f) => f.label).join(', ') })}</p>
              )}
            </div>
          );
        }
        const model = models?.find((m) => m.id === e.model);
        const name = String(e.after?.values.title ?? e.before?.values.title ?? '');
        const keys = [
          ...new Set([
            ...Object.keys(e.before?.values ?? {}),
            ...Object.keys(e.after?.values ?? {}),
          ]),
        ].filter((k) => JSON.stringify(e.before?.values[k]) !== JSON.stringify(e.after?.values[k]));
        return (
          <div key={i} className="fx1">
            <h4>
              {t(!e.before ? 'record_made' : !e.after ? 'record_removed' : 'record_changed', {
                name,
              })}
              {model && <i> {model.name}</i>}
            </h4>
            {e.after && (
              <dl className="vals">
                {keys.map((k) => {
                  const field = model?.fields.find((f) => f.key === k) as Field | undefined;
                  if (!field) return null;
                  const before = e.before?.values[k] as Value | undefined;
                  return (
                    <div key={k}>
                      <dt>{field.label}</dt>
                      <dd>
                        {before !== undefined && (
                          <>
                            <del>
                              <Shown field={field} value={before} />
                            </del>
                            <Icon name="arrow" size={13} />
                          </>
                        )}
                        <Shown field={field} value={e.after!.values[k] as Value | undefined} />
                      </dd>
                    </div>
                  );
                })}
              </dl>
            )}
          </div>
        );
      })}
    </>
  );
}

function Decide({ ask }: { ask: AskJ }) {
  const body = ask.body as Body;
  // Someone who holds the work fills it at once; what an agent prepared is read first.
  const byHand = ask.kind === 'result' && !ask.agent;
  const [values, setValues] = useState<Values>(body.values ?? {});
  const [editing, edit] = useState(byHand);
  const [refusing, refuse] = useState(false);
  const [text, setText] = useState('');
  const answer = useDo<{ do: Do; text?: string; values?: Values }>(
    (path, given) => call('POST', `${path}/requests/${ask.id}`, given),
    { then: ['requests', 'request', 'case', 'cases', 'models', 'records', 'record', 'changes'] },
  );
  const send = (what: Do, more: { text?: string; values?: Record<string, unknown> } = {}) =>
    answer.mutate({ do: what, ...more } as { do: Do; text?: string; values?: Values }, {
      onSuccess: () => tell(t(`did_${what}`)),
      onError: (e) => e instanceof ApiError && e.code === 'bad_values' && edit(true),
    });
  const accept = (e?: FormEvent) => {
    e?.preventDefault();
    if (!editing) return send('accept');
    // A field emptied by hand is emptied, not left as it was proposed.
    const given: Record<string, unknown> = { ...values };
    for (const key of Object.keys(body.values ?? {})) given[key] ??= null;
    send('accept', { values: given });
  };
  const busy = answer.isPending;
  const mail = body.action === 'send_message';

  const form = (
    <form className="ed" onSubmit={accept} id={`f-${ask.id}`}>
      {byHand && body.purpose && <p>{body.purpose}</p>}
      {(body.fields ?? []).map((f) => (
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
    </form>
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

  if (refusing)
    return (
      <form
        className="ed"
        onSubmit={(e) => {
          e.preventDefault();
          send(ask.kind === 'trouble' ? 'retry' : 'refuse', { text });
        }}
      >
        <Content ask={ask} />
        <textarea
          className="inp"
          rows={3}
          autoFocus
          required
          aria-label={t('what_to_change')}
          placeholder={t('what_to_change')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="row">
          <Button type="submit" kind="pri" busy={busy} disabled={!text.trim()}>
            {t('send_back')}
          </Button>
          <Button kind="gh" onClick={() => refuse(false)}>
            {t('cancel')}
          </Button>
        </div>
      </form>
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
                {t('send_again')}
              </Button>
              <Button busy={busy} onClick={() => send('accept')}>
                {t('it_left')}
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
              <Button kind="gh" onClick={() => edit(false)}>
                {t('cancel')}
              </Button>
            </>
          ) : (
            <>
              <Button kind="pri" busy={busy} onClick={() => send('retry')}>
                {t('try_again')}
              </Button>
              <Button onClick={() => refuse(true)}>{t('retry_with')}</Button>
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
                {byHand ? t('its_done') : mail ? t('send_this') : t('accept_this')}
              </Button>
            ) : (
              <Button kind="pri" busy={busy} onClick={() => accept()}>
                {mail ? t('send') : t('accept')}
              </Button>
            )}
            {!byHand && !editing && ask.kind !== 'change' && (
              <Button onClick={() => edit(true)}>{t('correct')}</Button>
            )}
            {!byHand && <Button onClick={() => refuse(true)}>{t('send_back')}</Button>}
            {['action', 'change'].includes(ask.kind) && (
              <Button kind="gh" busy={busy} onClick={() => send('refuse')}>
                {mail ? t('do_not_send') : t('refuse')}
              </Button>
            )}
          </>
        )}
      </div>
    </>
  );
}
