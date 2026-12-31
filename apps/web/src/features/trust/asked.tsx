// An agent whose work is no longer corrected: a person says whether it still has to ask.
import { Button, FormError, tell } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { t } from '../../i18n/index.ts';
import { type AskJ, call, useCompany, useDo } from '../../shared/api.ts';
import { about, type TrustBody } from './api.ts';
import './trust.css';

export const trustTitle = (ask: AskJ) =>
  t('ask_trust', { who: about(ask).name, what: about(ask).title });

export const Opened = ({ opens }: { opens: TrustBody['opens'] }) => (
  <ul>
    {opens.map((o) => (
      <li key={o}>{t(o === 'result' ? 'trust_result' : 'trust_change')}</li>
    ))}
  </ul>
);

function Read({ ask, children }: { ask: AskJ; children?: ReactNode }) {
  const { id: company } = useCompany();
  const { attribution, opens, seen, corrected } = about(ask);
  return (
    <div className="tr-asked">
      <p>{t(corrected ? 'trust_went' : 'trust_went_none', { n: corrected, of: seen })}</p>
      <section>
        <h3>{t('trust_no_more')}</h3>
        <Opened opens={opens} />
      </section>
      <section>
        <h3>{t('trust_stays')}</h3>
        <ul>
          <li>{t('trust_one_in')}</li>
          <li>{t('trust_back')}</li>
          <li>{t('trust_outside')}</li>
        </ul>
      </section>
      <Link className="lnk" to="/c/$company/diagram/$attribution" params={{ company, attribution }}>
        {t('trust_see')}
      </Link>
      {children}
    </div>
  );
}

/** For who only reads it, or once it is decided. */
export function TrustContent({ ask }: { ask: AskJ }) {
  const { do: what } = (ask.answer ?? {}) as { do?: string };
  return (
    <Read ask={ask}>
      {what && <p className="tx">{t(what === 'accept' ? 'trust_was_given' : 'trust_was_kept')}</p>}
      {ask.state === 'withdrawn' && <p className="tx">{t('ask_withdrawn')}</p>}
    </Read>
  );
}

export function TrustAsked({ ask }: { ask: AskJ }) {
  const { mayManage } = useCompany();
  const answer = useDo<'accept' | 'refuse'>(
    (path, what) => call('POST', `${path}/requests/${ask.id}`, { do: what }),
    { then: ['requests', 'request', 'trust', 'history'], quiet: true },
  );
  const send = (what: 'accept' | 'refuse') =>
    answer.mutate(what, {
      onSuccess: () => tell(t(what === 'accept' ? 'trust_was_given' : 'trust_was_kept')),
    });
  return (
    <Read ask={ask}>
      <FormError error={answer.error} />
      {!mayManage && <p className="tx">{t('trust_who_manages')}</p>}
      <div className="row">
        {mayManage && (
          <Button kind="pri" busy={answer.isPending} onClick={() => send('accept')}>
            {t('trust_give')}
          </Button>
        )}
        <Button busy={answer.isPending} onClick={() => send('refuse')}>
          {t('trust_keep')}
        </Button>
      </div>
    </Read>
  );
}
