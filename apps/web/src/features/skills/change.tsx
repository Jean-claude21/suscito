// An agent proposes to change a skill after being corrected: a person reads, tries, and decides.
import { Button, FormError, Icon, Loading, Problem, tell } from '@kete/ui';
import { Writing } from '@kete/writing';
import { type FormEvent, type ReactNode, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { type AskJ, call, useCompany, useDo } from '../../shared/api.ts';
import { Bits } from '../../shared/bits.tsx';
import { sentences } from '../../shared/sentences.ts';
import { useTeam } from '../../shared/team.tsx';
import { type ChangeJ, holderName, holdersOf, useChange, useMayShape } from './api.ts';
import { FirstSkill, FirstWritten } from './first.tsx';
import { Corrected, TriedOn } from './tried.tsx';

const about = (ask: AskJ) =>
  ask.body as { change: string; first?: boolean; title: string; because: string };
export const skillChangeTitle = (ask: AskJ) =>
  t(about(ask).first ? 'ask_first_skill' : 'ask_skill', { name: about(ask).title });

function Read({ ask, children }: { ask: AskJ; children?: (change: ChangeJ) => ReactNode }) {
  const { data, error, refetch } = useChange(about(ask).change);
  const team = useTeam();
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!data || !team.loaded) return <Loading />;
  const holders = data.skill ? holdersOf({ id: data.skill, everyone: data.everyone }, team) : [];
  return (
    <div className="sk-change">
      <p>{data.because}</p>
      {data.first ? (
        <FirstSkill change={data} />
      ) : (
        <section>
          <h3>{t('skill_would_say')}</h3>
          <Bits bits={data.edits.flatMap((e) => sentences(e.replace, e.with))} />
        </section>
      )}
      {(data.corrections.length > 0 || data.closed > 0) && (
        <section>
          <h3>{t('what_was_corrected')}</h3>
          <Corrected all={data.corrections} closed={data.closed} />
        </section>
      )}
      {data.outside && (
        <p className="warn">
          <Icon name="alert" size={14} /> {t('skill_outside')}
        </p>
      )}
      {data.tried.length > 0 && <TriedOn all={data.tried} />}
      {ask.state === 'open' && holders.length > 0 && (
        <p className="tx">
          {t('skill_followed', { list: holders.map((h) => holderName(h, team)).join(', ') })}
        </p>
      )}
      {children?.(data)}
    </div>
  );
}

/** For who only reads it, or once it is decided. */
export function SkillChangeContent({ ask }: { ask: AskJ }) {
  const { first } = about(ask);
  const { do: what, text } = (ask.answer ?? {}) as { do?: string; text?: string };
  return (
    <Read ask={ask}>
      {() =>
        what && (
          <p className="tx">
            {t(
              what === 'accept'
                ? first
                  ? 'skill_was_made'
                  : 'skill_was_changed'
                : first
                  ? 'skill_was_left'
                  : 'skill_was_kept',
            )}
            {text && ` ${t('lesson_because', { why: text })}`}
          </p>
        )
      }
    </Read>
  );
}

export const SkillChangeAsked = ({ ask }: { ask: AskJ }) => (
  <Read ask={ask}>{(change) => <Decide ask={ask} change={change} />}</Read>
);

function Decide({ ask, change }: { ask: AskJ; change: ChangeJ }) {
  const { mayManage } = useCompany();
  const team = useTeam();
  const shapes = useMayShape();
  const first = !change.skill;
  const may = change.skill
    ? shapes({ id: change.skill, everyone: change.everyone }, team)
    : mayManage;
  const [mode, setMode] = useState<'read' | 'write' | 'refuse'>('read');
  const [text, setText] = useState('');
  /** The version they began from: what someone else writes meanwhile is not lost. */
  const [from, setFrom] = useState(change.now);
  const [why, setWhy] = useState('');
  const answer = useDo<object>((path, given) => call('POST', `${path}/requests/${ask.id}`, given), {
    then: ['requests', 'request', 'case', 'skills', 'skill-change', 'work'],
    quiet: true,
  });
  const trying = useDo<void>((path) => call('POST', `${path}/skill-changes/${change.id}/try`), {
    then: ['skill-change'],
    quiet: true,
  });
  const accept = (values?: object) =>
    answer.mutate(
      { do: 'accept', ...(values && { values }) },
      {
        onSuccess: () =>
          tell(
            first
              ? t('did_make_skill', { who: team.who(change.agent ?? '')?.name ?? '' })
              : t('did_change_skill', { name: change.name }),
          ),
      },
    );
  const write = () => {
    setText(change.after ?? change.text);
    setFrom(change.now);
    setMode('write');
  };
  const busy = answer.isPending;
  if (mode === 'write' && first)
    return (
      <FirstWritten
        change={change}
        busy={busy}
        error={answer.error}
        onSave={accept}
        onClose={() => setMode('read')}
      />
    );
  if (mode === 'write')
    return (
      <form
        className="ed"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          accept({ text, version: from });
        }}
      >
        <Writing
          label={t('skill_text')}
          required
          autoFocus
          rows={12}
          max={50_000}
          value={text}
          onChange={setText}
        />
        <FormError error={answer.error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={busy} disabled={!text.trim()}>
            {t('skill_change_it')}
          </Button>
          <Button kind="gh" onClick={() => setMode('read')}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    );
  if (mode === 'refuse')
    return (
      <form
        className="ed"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          answer.mutate(
            { do: 'refuse', ...(why.trim() && { text: why.trim() }) },
            { onSuccess: () => tell(t(first ? 'skill_was_left' : 'did_keep_skill')) },
          );
        }}
      >
        <label className="fd">
          <span>{t('skill_why_not')}</span>
          <textarea
            className="inp"
            rows={2}
            autoFocus
            maxLength={1000}
            value={why}
            onChange={(e) => setWhy(e.target.value)}
          />
          <small className="tx">{t('skill_why_not_tip')}</small>
        </label>
        <FormError error={answer.error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={busy}>
            {t(first ? 'skill_first_leave' : 'skill_leave_it')}
          </Button>
          <Button kind="gh" onClick={() => setMode('read')}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    );
  const moved = change.after === null;
  const mayTry = may && !first && !moved && !change.tried.length;
  return (
    <>
      {moved && <p className="warn">{t('skill_moved_since')}</p>}
      {!may && <p className="tx">{t(first ? 'skill_first_manager' : 'skill_manager')}</p>}
      <FormError error={answer.error ?? trying.error} />
      <div className="row">
        {may && !moved && (
          <Button kind="pri" busy={busy} onClick={() => accept()}>
            {t(first ? 'skill_first_give' : 'skill_change_it')}
          </Button>
        )}
        {mayTry && (
          <Button busy={trying.isPending} onClick={() => trying.mutate()}>
            {t('skill_try_it')}
          </Button>
        )}
        {may && (
          <Button kind={moved ? 'pri' : ''} onClick={write}>
            {t('skill_write_it')}
          </Button>
        )}
        <Button kind="gh" onClick={() => setMode('refuse')}>
          {t(first ? 'skill_first_leave' : 'skill_leave_it')}
        </Button>
      </div>
      {mayTry && <p className="tx">{t('skill_try_tip')}</p>}
    </>
  );
}
