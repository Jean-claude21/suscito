import { Link } from '@tanstack/react-router';
import { type AskJ, useCompany } from '../../shared/api.ts';
import { ofName, t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { requestTitle } from './request.tsx';

const DID = ['accept', 'refuse', 'reply', 'retry', 'skip', 'other'] as const;

/** « Claire, à la place d'Awa » : whoever decided, and for whom. */
export function Decider({ by, standsFor }: { by: string; standsFor?: string | null }) {
  const { who } = useTeam();
  const name = (id: string) => who(id)?.name ?? t('someone_gone');
  return (
    <>
      <b>{name(by)}</b>
      {standsFor && t('standing_for', { of: ofName(name(standsFor)) })}
    </>
  );
}

/** What someone decided, in one line, with the way to it. */
export function Settled({ ask }: { ask: AskJ }) {
  const { id: company } = useCompany();
  const { who } = useTeam();
  const did = DID.find((d) => d === ask.answer?.do) ?? 'accept';
  const by = ask.answeredBy?.id ?? '';
  return (
    <span className="setl">
      <Face who={who(by)} size={22} />
      <span>
        <Decider by={by} standsFor={ask.standsFor} /> {t(`settled_${did}`)}{' '}
        <Link
          className="lnk"
          to="/c/$company/requests/$request"
          params={{ company, request: ask.id }}
        >
          {requestTitle(ask)}
        </Link>
        {ask.caseTitle && ask.caseTitle !== requestTitle(ask) && <i>{ask.caseTitle}</i>}
      </span>
    </span>
  );
}
