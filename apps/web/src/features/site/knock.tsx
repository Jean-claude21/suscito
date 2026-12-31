import { Button, FormError } from '@kete/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useId } from 'react';
import { call, useMe } from '../../shared/api.ts';
import { currentLocale, t } from '../../i18n/index.ts';
import { said, words } from './words.ts';

/** The door of the first page: an account when it is open, an invitation to ask for when it is not. */
export function Knock() {
  const w = words();
  const id = useId();
  const go = useNavigate();
  const { data: me } = useMe();
  const door = useQuery({
    queryKey: ['door'],
    queryFn: () => call<{ open: boolean }>('GET', '/auth/door'),
    staleTime: Infinity,
  });
  const ask = useMutation({
    mutationFn: (email: string) =>
      call('POST', '/auth/invitation', { email, locale: currentLocale() }),
  });
  if (me)
    return (
      <Link className="btn pri big" to="/start">
        {t('open_suscito')}
      </Link>
    );
  if (ask.isSuccess)
    return (
      <p className="ld-asked" role="status">
        {said(w.asked, 'email', ask.variables)}
      </p>
    );
  const open = door.data?.open ?? false;
  return (
    <form
      className="ld-knock"
      onSubmit={(e) => {
        e.preventDefault();
        const email = String(new FormData(e.currentTarget).get('email'));
        if (open) void go({ to: '/sign-up', search: { email } });
        else ask.mutate(email);
      }}
    >
      <label className="sr" htmlFor={id}>
        {w.mail}
      </label>
      <input
        id={id}
        className="inp"
        name="email"
        type="email"
        autoComplete="email"
        placeholder={w.mail_example}
        required
        maxLength={254}
      />
      <Button type="submit" kind="pri" busy={ask.isPending || door.isPending}>
        {open ? w.enter : w.ask_in}
      </Button>
      <FormError error={ask.error} />
      <p className="ld-note">
        {open ? w.enter_note : w.ask_in_note}{' '}
        <Link to="/legal/$page" params={{ page: 'privacy' }}>
          {t('legal_privacy')}
        </Link>
      </p>
    </form>
  );
}
