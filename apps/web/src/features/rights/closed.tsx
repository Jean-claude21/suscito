import { Button, Icon, Loading, Problem } from '@kete/ui';
import { type FormEvent, useState } from 'react';
import { call, useCompany, useDo, useRead } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { CASES } from './pages.ts';

/** A page closed to whoever comes: its name, and a way to ask for it. Nothing of what it holds. */
export function Closed({ page }: { page: string }) {
  const { seeing } = useCompany();
  const { data, error, refetch } = useRead<{ name: string | null; level: string; asked: boolean }>(
    ['rights', 'page', page],
    `/rights/page/${page}`,
  );
  const [note, setNote] = useState('');
  const ask = useDo<void>((path) => call('POST', `${path}/rights/ask`, { page, note }), {
    then: ['rights'],
  });
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  // Open since: the page itself is on its way.
  if (!data || data.level !== 'none') return <Loading />;
  const name = page === CASES ? t('nav_cases') : (data.name ?? '');
  const send = (e: FormEvent) => {
    e.preventDefault();
    ask.mutate();
  };
  return (
    <div className="empty big closed">
      <span className="bdg">
        <Icon name="lock" size={20} />
      </span>
      <h1>{t('page_closed', { name })}</h1>
      {data.asked ? (
        <p role="status">{t('access_asked')}</p>
      ) : seeing ? null : (
        <form onSubmit={send}>
          <p>{t('page_closed_tip')}</p>
          <textarea
            className="inp"
            rows={2}
            maxLength={500}
            aria-label={t('access_note')}
            placeholder={t('access_note')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button type="submit" kind="pri" busy={ask.isPending}>
            {t('ask_access')}
          </Button>
        </form>
      )}
    </div>
  );
}
