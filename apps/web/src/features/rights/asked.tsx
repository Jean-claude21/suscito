import { Button, tell } from '@kete/ui';
import { useState } from 'react';
import { type AskJ, call, useDo } from '../../shared/api.ts';
import type { Level } from '../../shared/rights.ts';
import { t } from '../../i18n/index.ts';
import { LevelSelect } from './level.tsx';
import { CASES } from './pages.ts';

interface Body {
  who: string;
  name: string;
  page: string;
  title: string;
  note: string;
}
const bodyOf = (ask: AskJ) => ask.body as unknown as Body;
export const accessTitle = (ask: AskJ) => {
  const { name, page, title } = bodyOf(ask);
  return t('access_wanted', { who: name, name: page === CASES ? t('nav_cases') : title });
};

export const AccessContent = ({ ask }: { ask: AskJ }) => {
  const { note } = bodyOf(ask);
  return note ? <p className="asis">{note}</p> : <p className="tx">{t('access_no_note')}</p>;
};

/** Someone would see a page: who manages says how far, or no. */
export function AccessAsked({ ask }: { ask: AskJ }) {
  const { page, name } = bodyOf(ask);
  const [level, setLevel] = useState<Level>('read');
  const answer = useDo<object>((path, given) => call('POST', `${path}/requests/${ask.id}`, given), {
    then: ['requests', 'request', 'rights'],
  });
  const send = (given: object, said: 'did_open' | 'did_not_open') =>
    answer.mutate(given, { onSuccess: () => tell(t(said, { name })) });
  return (
    <>
      <AccessContent ask={ask} />
      <div className="row">
        <LevelSelect
          page={page}
          name={t('access_level')}
          value={level}
          onChange={(next) => next && setLevel(next)}
        />
        <Button
          kind="pri"
          busy={answer.isPending}
          disabled={level === 'none'}
          onClick={() => send({ do: 'accept', values: { level } }, 'did_open')}
        >
          {t('open_access')}
        </Button>
        <Button
          kind="gh"
          busy={answer.isPending}
          onClick={() => send({ do: 'refuse' }, 'did_not_open')}
        >
          {t('refuse')}
        </Button>
      </div>
    </>
  );
}
