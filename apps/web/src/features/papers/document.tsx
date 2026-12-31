// The document of one record: looked at, taken, sent, and what left before.
import { Button, Icon, Loading, PageHead, Problem, tell } from '@kete/ui';
import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useCompany } from '../../shared/api.ts';
import { useOpenApps } from '../../shared/apps.ts';
import { fullDate, t, when } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { type SentJ, useMade } from './api.ts';
import { Sheets } from './sheets.tsx';
import { Sending } from './send.tsx';

export function Document() {
  const { model, record } = useParams({ strict: false }) as { model: string; record: string };
  const { id: company, path, mayManage } = useCompany();
  const { data: made, error, refetch } = useMade(record);
  const app = useOpenApps()?.find((a) => a.models.includes(model));
  const [sending, send] = useState(false);
  const back = (
    <Link
      className="ib"
      to="/c/$company/base/$model/$record"
      params={{ company, model, record }}
      aria-label={t('back_to_record')}
      title={t('back_to_record')}
    >
      <Icon name="left" />
    </Link>
  );
  if (error)
    return (
      <>
        <PageHead title={t('document')} back={back} />
        <Problem error={error} retry={() => void refetch()} />
      </>
    );
  if (!made) return <Loading />;
  const lost = made.unwritten.length > 0;
  return (
    <>
      <PageHead title={made.name} back={back}>
        <a className="btn" href={`${path}/records/${record}/paper.pdf`} download={made.name}>
          <Icon name="download" size={15} />
          <span>{t('export_get')}</span>
        </a>
        {made.sends && (
          <Button kind="pri" icon="mail" disabled={lost} onClick={() => send(true)}>
            {t('send')}
          </Button>
        )}
      </PageHead>
      <div className="paper2">
        <div className="paper2-p" role="region" tabIndex={0} aria-label={t('paper_shown')}>
          <Sheets made={made} />
        </div>
        <aside aria-label={t('paper_sent')}>
          <h2>{t('paper_sent')}</h2>
          {made.sent.length ? (
            <ul className="sent2">
              {made.sent.map((s) => (
                <Left key={s.id} sent={s} />
              ))}
            </ul>
          ) : (
            <p className="tx">{t(made.sends ? 'paper_never_sent' : 'paper_never_left')}</p>
          )}
          {mayManage && app && (
            <Link
              className="lnk"
              to="/c/$company/setup/$app/$what"
              params={{ company, app: app.id, what: 'documents' }}
              search={{ table: model }}
            >
              {t('paper_change')}
            </Link>
          )}
        </aside>
      </div>
      {sending && (
        <Sending
          record={record}
          made={made}
          onClose={() => send(false)}
          onSent={(to) => {
            send(false);
            tell(t('paper_did_send', { to }));
          }}
        />
      )}
    </>
  );
}

/** One that left: to whom, and as it was. */
function Left({ sent: s }: { sent: SentJ }) {
  const { path } = useCompany();
  const { nameOf } = useTeam();
  return (
    <li>
      <b>{s.to || t('paper_to_hidden')}</b>
      <span>
        <time dateTime={s.at} title={fullDate(s.at)}>
          {when(s.at)}
        </time>
        {s.by && ` · ${nameOf({ kind: 'person', id: s.by })}`}
      </span>
      {s.state !== 'done' && (
        <span className={s.state === 'doing' ? '' : 'bad'}>{t(`paper_state_${s.state}`)}</span>
      )}
      {s.open && (
        <a className="lnk" href={`${path}/papers/sent/${s.id}`} target="_blank" rel="noreferrer">
          {t('paper_as_it_was')}
        </a>
      )}
    </li>
  );
}
