import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import type { FormEvent } from 'react';
import { call, client, useMe } from '../api.ts';
import { t } from '../i18n/index.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, Field, FormError } from '../ui/kit.tsx';
import { PublicFrame } from '../public/frame.tsx';
import { useSignOut } from './account.tsx';

/** The companies of a person, and a new one. */
export function Start() {
  const { data: me } = useMe();
  const go = useNavigate();
  const signOut = useSignOut();
  const make = useMutation({
    mutationFn: (name: string) => call<{ id: string }>('POST', '/v1/companies', { name }),
    onSuccess: async ({ id }) => {
      await client.invalidateQueries({ queryKey: ['me'] });
      await go({ to: '/c/$company/today', params: { company: id } });
    },
  });
  if (!me) return null;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    make.mutate(String(new FormData(e.currentTarget).get('name')));
  };
  return (
    <PublicFrame>
      <h1>
        {t(me.companies.length ? 'your_companies' : 'welcome', { name: me.name.split(' ')[0]! })}
      </h1>
      {me.companies.length > 0 && (
        <div className="rl">
          {me.companies.map((c) => (
            <Link key={c.id} className="tl" to="/c/$company/today" params={{ company: c.id }}>
              <span className="xt">
                <Icon name="folder" size={14} />
              </span>
              <span>
                <b>{c.name}</b>
                <i>{t(`role_${c.role}`)}</i>
              </span>
              <Icon name="right" size={14} />
            </Link>
          ))}
        </div>
      )}
      <form className="ed" onSubmit={submit}>
        <h2>{t(me.companies.length ? 'another_company' : 'first_company')}</h2>
        <Field label={t('company_name')} help={t('company_name_tip')}>
          <input className="inp" name="name" required maxLength={80} />
        </Field>
        <FormError error={make.error} />
        <Button type="submit" kind="pri" busy={make.isPending}>
          {t('create')}
        </Button>
      </form>
      <button type="button" className="lnk" onClick={() => void signOut()}>
        {t('sign_out')}
      </button>
    </PublicFrame>
  );
}

/** The link of an invitation. */
export function Join() {
  const { token = '' } = useSearch({ strict: false }) as { token?: string };
  const { data: me } = useMe();
  const go = useNavigate();
  const join = useMutation({
    mutationFn: () => call<{ company: string }>('POST', '/v1/join', { token }),
    onSuccess: async ({ company }) => {
      await client.invalidateQueries({ queryKey: ['me'] });
      await go({ to: '/c/$company/today', params: { company } });
    },
  });
  const next = { next: `/join?token=${encodeURIComponent(token)}` };
  return (
    <PublicFrame>
      <h1>{t('you_are_invited')}</h1>
      {me ? (
        <>
          <p>{t('join_as', { email: me.email })}</p>
          <FormError error={join.error} />
          <Button kind="pri" busy={join.isPending} onClick={() => join.mutate()}>
            {t('join')}
          </Button>
        </>
      ) : (
        <>
          <p>{t('join_first')}</p>
          <div className="row">
            <Link className="btn pri" to="/sign-up" search={next}>
              {t('create_account')}
            </Link>
            <Link className="btn" to="/sign-in" search={next}>
              {t('sign_in')}
            </Link>
          </div>
        </>
      )}
    </PublicFrame>
  );
}

/** The terms changed since they were accepted. */
export function Terms() {
  const signOut = useSignOut();
  const accept = useMutation({
    mutationFn: () => call('POST', '/v1/me/terms', { accepted: true }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['me'] }),
  });
  return (
    <PublicFrame>
      <h1>{t('terms_changed')}</h1>
      <p>{t('terms_changed_tip')}</p>
      <p>
        <Link className="lnk" to="/legal/$page" params={{ page: 'terms' }} target="_blank">
          {t('legal_terms')}
        </Link>{' '}
        ·{' '}
        <Link className="lnk" to="/legal/$page" params={{ page: 'privacy' }} target="_blank">
          {t('legal_privacy')}
        </Link>
      </p>
      <FormError error={accept.error} />
      <div className="row">
        <Button kind="pri" busy={accept.isPending} onClick={() => accept.mutate()}>
          {t('i_accept_them')}
        </Button>
        <Button kind="gh" onClick={() => void signOut()}>
          {t('sign_out')}
        </Button>
      </div>
    </PublicFrame>
  );
}
