import { Link } from '@tanstack/react-router';
import { type AskJ, useCompany } from '../../shared/api.ts';
import { fullDate, ofName, t, when } from '../../i18n/index.ts';
import { actionName, Face, useTeam } from '../../shared/team.tsx';
import { AccessAsked, accessTitle } from '../rights/index.ts';
import { LessonAsked, lessonTitle } from '../memory/index.ts';
import { SkillChangeAsked, SkillChangeContent, skillChangeTitle } from '../skills/index.ts';
import { TrustAsked, TrustContent, trustTitle } from '../trust/index.ts';
import type { Body, Kept } from './body.ts';
import { Content } from './content.tsx';
import { Decide } from './decide.tsx';
import { PieceShown } from './piece.tsx';
import { Decider } from './settled.tsx';
import { versionOf } from './versions.tsx';

/** What is asked, in one line. */
export function requestTitle(ask: AskJ): string {
  const { title = '', action, values, problem, just } = ask.body as Body;
  switch (ask.kind) {
    case 'action':
      return action === 'send_message'
        ? t(just ? 'ask_read_answer' : 'ask_send', { to: String(values?.to ?? '') })
        : action === 'use_tool'
          ? t('ask_tool', { service: String(values?.service ?? ''), what: title })
          : t('ask_action', { what: actionName(action ?? title) });
    case 'question':
      return title;
    case 'result':
      return ask.agent ? t('ask_result', { what: title }) : title;
    case 'change':
      return t('ask_change');
    case 'lesson':
      return lessonTitle(ask);
    case 'skill':
      return skillChangeTitle(ask);
    case 'trust':
      return trustTitle(ask);
    case 'access':
      return accessTitle(ask);
    case 'trouble':
      if (action === 'use_tool')
        return t(problem === 'action_unsure' ? 'ask_unsure_tool' : 'ask_failed_tool', {
          service: String(values?.service ?? ''),
        });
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
  /** Someone asks in their own name. */
  const asker = ask.kind === 'access' ? who(String(ask.body.who)) : agent;
  const mine = ask.person === me.id;
  const may = mayWork && (mine || (mayManage && !(ask.body as Body).only));
  const title = requestTitle(ask);
  const version = versionOf(ask);
  const from = [agent?.name, ask.attribution ?? (inCase ? null : ask.caseTitle)]
    .filter((part) => part && part !== title)
    .join(' · ');
  const top = (
    <>
      <Face who={asker ?? who(ask.person)} size={34} />
      <span>
        <b>{title}</b>
        <i>{from}</i>
      </span>
      {version && <span className="ft">{t('nth_version', { n: version })}</span>}
      {ask.trial && !inCase && <span className="ft">{t('is_trial_short')}</span>}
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
            <>
              {ask.standsFor && ask.answeredBy && (
                <p>
                  <Decider by={ask.answeredBy.id} standsFor={ask.standsFor} /> {t('decided')}
                </p>
              )}
              {ask.kind === 'skill' ? (
                <SkillChangeContent ask={ask} />
              ) : ask.kind === 'trust' ? (
                <TrustContent ask={ask} />
              ) : (
                <Answered ask={ask} />
              )}
            </>
          ) : may ? (
            ask.kind === 'lesson' ? (
              <LessonAsked key={ask.id} ask={ask} />
            ) : ask.kind === 'skill' ? (
              <SkillChangeAsked key={ask.id} ask={ask} />
            ) : ask.kind === 'trust' ? (
              <TrustAsked key={ask.id} ask={ask} />
            ) : ask.kind === 'access' ? (
              <AccessAsked key={ask.id} ask={ask} />
            ) : (
              <Decide key={ask.id} ask={ask} />
            )
          ) : (
            <>
              <Content ask={ask} />
              <p className="tx">
                {t('ask_waits', { who: who(ask.person)?.name ?? '' })}
                {ask.standsFor &&
                  t('standing_for_end', { of: ofName(who(ask.standsFor)?.name ?? '') })}
              </p>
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

/** What was answered, as long as someone reads it again. */
function Answered({ ask }: { ask: AskJ }) {
  const { id: company } = useCompany();
  if (ask.state === 'withdrawn') return <p className="tx">{t('ask_withdrawn')}</p>;
  const { piece, before } = ask.body as Body;
  const { do: what, text, piece: given, next } = (ask.answer ?? {}) as Kept;
  if (!text && given === undefined) return <p className="tx">{t('ask_answered')}</p>;
  if (what === 'refuse')
    return (
      <>
        <p className="tx">{t('change_asked')}</p>
        <p className="asis">{text}</p>
        {next && (
          <Link
            className="lnk"
            to="/c/$company/requests/$request"
            params={{ company, request: next }}
          >
            {t('see_version', { n: (before?.version ?? 0) + 2 })}
          </Link>
        )}
      </>
    );
  return (
    <>
      {text && <p className="asis">{text}</p>}
      {piece && given !== undefined && <PieceShown piece={piece} value={given} />}
    </>
  );
}
