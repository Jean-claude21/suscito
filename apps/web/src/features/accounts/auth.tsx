import { Button, Field, FormError, Password } from '@kete/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import type { FormEvent } from 'react';
import { call, client, type Me } from '../../shared/api.ts';
import { currentLocale, setLocale, t } from '../../i18n/index.ts';
import { PublicFrame } from '../site/index.ts';

const read = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
};
/** Only a place of ours: an address given in a link never leads elsewhere. */
export const inside = (next: string | undefined) =>
  next && /^\/(?![/\\])/.test(next) ? next : '/start';

function useEnter() {
  const go = useNavigate();
  const { next } = useSearch({ strict: false }) as { next?: string };
  return async () => {
    await client.resetQueries();
    await go({ href: inside(next) });
  };
}
const useNext = () => {
  const { next } = useSearch({ strict: false }) as { next?: string };
  return next ? { next } : {};
};

export function SignIn() {
  const enter = useEnter();
  const next = useNext();
  const sign = useMutation({
    mutationFn: (form: object) => call<Me>('POST', '/auth/sign-in', form),
    onSuccess: (me) => {
      setLocale(me.locale);
      return enter();
    },
  });
  return (
    <PublicFrame>
      <h1>{t('sign_in')}</h1>
      <form className="ed" onSubmit={(e) => sign.mutate(read(e))}>
        <Field label={t('email')}>
          <input
            className="inp"
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            autoFocus
          />
        </Field>
        <Password label={t('password')} name="password" autoComplete="current-password" />
        <Link className="lnk" to="/forgot">
          {t('forgot_password')}
        </Link>
        <FormError error={sign.error} />
        <Button type="submit" kind="pri" busy={sign.isPending}>
          {t('sign_in')}
        </Button>
      </form>
      <p>
        {t('no_account')}{' '}
        <Link className="lnk" to="/sign-up" search={next}>
          {t('create_account')}
        </Link>
      </p>
    </PublicFrame>
  );
}

export function SignUp() {
  const door = useQuery({
    queryKey: ['door'],
    queryFn: () => call<{ open: boolean }>('GET', '/auth/door'),
    staleTime: Infinity,
  });
  const enter = useEnter();
  const next = useNext();
  const { email } = useSearch({ strict: false }) as { email?: string };
  const sign = useMutation({
    mutationFn: (form: Record<string, string>) =>
      call<Me>('POST', '/auth/sign-up', {
        ...form,
        terms: form.terms === 'on',
        locale: currentLocale(),
      }),
    onSuccess: enter,
  });
  return (
    <PublicFrame>
      <h1>{t('create_account')}</h1>
      {door.data?.open === false && <p role="status">{t('door_closed')}</p>}
      <form className="ed" onSubmit={(e) => sign.mutate(read(e))}>
        <Field label={t('your_name')}>
          <input
            className="inp"
            name="name"
            autoComplete="name"
            required
            maxLength={80}
            autoFocus
          />
        </Field>
        <Field label={t('email')}>
          <input
            className="inp"
            name="email"
            type="email"
            defaultValue={email}
            autoComplete="email"
            required
            maxLength={254}
          />
        </Field>
        <Password label={t('password_10')} name="password" autoComplete="new-password" />
        <Password label={t('password_again')} name="confirm" autoComplete="new-password" />
        <label className="yes">
          <input type="checkbox" name="terms" required />
          <span>
            {t('i_accept')}{' '}
            <Link className="lnk" to="/legal/$page" params={{ page: 'terms' }} target="_blank">
              {t('the_terms')}
            </Link>{' '}
            {t('and')}{' '}
            <Link className="lnk" to="/legal/$page" params={{ page: 'privacy' }} target="_blank">
              {t('the_privacy')}
            </Link>
            .
          </span>
        </label>
        <FormError error={sign.error} />
        <Button type="submit" kind="pri" busy={sign.isPending}>
          {t('create_account')}
        </Button>
        <p className="tx">{t('why_data')}</p>
      </form>
      <p>
        {t('have_account')}{' '}
        <Link className="lnk" to="/sign-in" search={next}>
          {t('sign_in')}
        </Link>
      </p>
    </PublicFrame>
  );
}

export function Forgot() {
  const ask = useMutation({ mutationFn: (form: object) => call('POST', '/auth/forgot', form) });
  return (
    <PublicFrame>
      <h1>{t('forgot_password')}</h1>
      {ask.isSuccess ? (
        <p role="status">{t('forgot_sent')}</p>
      ) : (
        <form className="ed" onSubmit={(e) => ask.mutate(read(e))}>
          <p>{t('forgot_tip')}</p>
          <Field label={t('email')}>
            <input
              className="inp"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              autoFocus
            />
          </Field>
          <FormError error={ask.error} />
          <Button type="submit" kind="pri" busy={ask.isPending}>
            {t('send_link')}
          </Button>
        </form>
      )}
      <Link className="lnk" to="/sign-in">
        {t('back_sign_in')}
      </Link>
    </PublicFrame>
  );
}

export function Reset() {
  const { token = '' } = useSearch({ strict: false }) as { token?: string };
  const reset = useMutation({
    mutationFn: (form: object) => call('POST', '/auth/reset', { ...form, token }),
    // Every session was closed, this one included.
    onSuccess: () => client.resetQueries(),
  });
  return (
    <PublicFrame>
      <h1>{t('new_password')}</h1>
      {reset.isSuccess ? (
        <>
          <p role="status">{t('password_changed')}</p>
          <Link className="btn pri" to="/sign-in">
            {t('sign_in')}
          </Link>
        </>
      ) : (
        <form className="ed" onSubmit={(e) => reset.mutate(read(e))}>
          <Password label={t('password_10')} name="password" autoComplete="new-password" />
          <Password label={t('password_again')} name="confirm" autoComplete="new-password" />
          <FormError error={reset.error} />
          <Button type="submit" kind="pri" busy={reset.isPending}>
            {t('save')}
          </Button>
        </form>
      )}
    </PublicFrame>
  );
}
