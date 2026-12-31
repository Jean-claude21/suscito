// What an absence changes on the first page: for whom one decides, and what one finds on coming back.
import { Button, fullDate, when } from '@kete/ui';
import type { ReactNode } from 'react';
import { type AskJ, useCompany } from '../../shared/api.ts';
import { ofName, t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { Settled } from '../requests/index.ts';
import { dayOf, useAbsence, useAbsenceText, useBack, useReadBack } from './data.ts';

/** What waits, apart for each person one stands in for, then one's own. */
export function ForWhom({
  asks,
  children,
}: {
  asks: AskJ[];
  children: (these: AskJ[]) => ReactNode;
}) {
  const { who } = useTeam();
  const { data } = useAbsence();
  const whose = [...new Set(asks.flatMap((a) => a.standsFor ?? []))];
  const own = asks.filter((a) => !a.standsFor);
  return (
    <>
      {whose.map((id) => {
        const person = who(id);
        const until = data?.instead.find((a) => a.person === id)?.until;
        return (
          <section key={id} className="forw">
            <h2>
              <Face who={person} size={24} />
              {t('in_place_of', { of: ofName(person?.name ?? t('someone_gone')) })}
              <small>{until ? t('stands_until', { day: dayOf(until) }) : t('stands_open')}</small>
            </h2>
            {children(asks.filter((a) => a.standsFor === id))}
          </section>
        );
      })}
      {own.length > 0 && (
        <>
          <h2>{t(whose.length ? 'for_you' : 'to_decide')}</h2>
          {children(own)}
        </>
      )}
    </>
  );
}

/** Who stands in for one, and what they decided meanwhile. */
export function BackCard() {
  const { me, seeing } = useCompany();
  const { who } = useTeam();
  const { data } = useAbsence();
  const said = useAbsenceText();
  const back = useBack();
  const read = useReadBack();
  const now = data?.own ?? data?.back;
  if (!now) return null;
  const { own } = data!;
  const name = who(now.standIn)?.name ?? t('someone_gone');
  return (
    <section className="backc" aria-label={t('away_title')}>
      <header>
        <h2>{own ? said(own, name) : t('while_away')}</h2>
        {!seeing &&
          (own ? (
            <Button kind="pri" busy={back.isPending} onClick={() => back.mutate(me.id)}>
              {t(own.beganAt ? 'i_am_back' : 'away_give_up')}
            </Button>
          ) : (
            <Button icon="check" busy={read.isPending} onClick={() => read.mutate()}>
              {t('has_read')}
            </Button>
          ))}
      </header>
      {now.beganAt &&
        (now.decided.length ? (
          <ul className="told">
            {now.decided.map((ask) => (
              <li key={ask.id}>
                <Settled ask={ask} />
                <time dateTime={ask.answeredAt!} title={fullDate(ask.answeredAt!)}>
                  {when(ask.answeredAt!)}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="tx">{t('nothing_decided_for')}</p>
        ))}
      {!own && <p className="tx">{t('rest_waits')}</p>}
    </section>
  );
}
