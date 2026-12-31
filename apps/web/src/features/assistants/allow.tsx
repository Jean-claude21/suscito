import { Button, Field, FormError, Loading } from '@kete/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { t } from '../../i18n/index.ts';
import { call, useMe } from '../../shared/api.ts';
import { keptHere } from '../../shared/keep.ts';
import { PublicFrame } from '../site/index.ts';
import { AssistantLogo, type Level, LevelChoice } from './level.tsx';
import './assistants.css';

const HERE = /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/;

/** A program asks to be let in: the person says where, how far, or no. */
export function Allow() {
  const { data: me } = useMe();
  const [query] = useState(location.search);
  const asked = useQuery({
    queryKey: ['allow', query],
    queryFn: () => call<{ name: string; host: string }>('GET', `/v1/me/allow${query}`),
    retry: false,
  });
  const [company, choose] = useState(() => keptHere('company') ?? '');
  const [level, setLevel] = useState<Level>('propose');
  const answer = useMutation({
    mutationFn: (yes: boolean) =>
      call<{ to: string }>('POST', '/v1/me/allow', {
        ...Object.fromEntries(new URLSearchParams(query)),
        yes,
        ...(yes ? { company: at!.id, level: may } : {}),
      }),
    onSuccess: ({ to }) => location.assign(to),
  });
  if (!me) return null;
  const at = me.companies.find((c) => c.id === company) ?? me.companies[0];
  const only = at?.role === 'reader';
  const may = only ? 'read' : level;
  if (asked.error)
    return (
      <PublicFrame>
        <h1>{t('allow_broken_title')}</h1>
        <p>{t('error_allow_broken')}</p>
      </PublicFrame>
    );
  if (!asked.data)
    return (
      <PublicFrame>
        <Loading />
      </PublicFrame>
    );
  const { name, host } = asked.data;
  // Sent back: what follows is on the other side, and this page may stay open.
  if (answer.isSuccess)
    return (
      <PublicFrame>
        <h1>{t(answer.variables ? 'allow_done' : 'allow_refused', { name })}</h1>
        <p>{t('allow_go_back')}</p>
      </PublicFrame>
    );
  return (
    <PublicFrame>
      <h1>{t('allow_title', { name })}</h1>
      <p className="ask-from">
        <AssistantLogo host={host} />
        <span>{HERE.test(host) ? t('allow_here') : t('allow_host', { host })}</span>
      </p>
      {at ? (
        <form
          className="ed"
          onSubmit={(e) => {
            e.preventDefault();
            answer.mutate(true);
          }}
        >
          {me.companies.length > 1 ? (
            <Field label={t('allow_where')}>
              <select className="inp" value={at.id} onChange={(e) => choose(e.target.value)}>
                {me.companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <p>{t('allow_in', { company: at.name })}</p>
          )}
          <LevelChoice value={may} onChange={setLevel} only={only} />
          <p className="tx">{t('allow_limits', { email: me.email })}</p>
          <FormError error={answer.error} />
          <div className="row">
            <Button type="submit" kind="pri" busy={answer.isPending}>
              {t('allow')}
            </Button>
            <Button kind="gh" disabled={answer.isPending} onClick={() => answer.mutate(false)}>
              {t('refuse')}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p>{t('allow_no_company')}</p>
          <p>
            <Link className="btn pri" to="/start">
              {t('first_company')}
            </Link>
          </p>
        </>
      )}
    </PublicFrame>
  );
}
