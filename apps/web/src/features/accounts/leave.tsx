// Leaving for good: what still leans on this person first, then their password.
import { Button, Dialog, FormError, Icon, Loading, Password } from '@kete/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { call, client } from '../../shared/api.ts';
import { drafts } from '../../shared/keep.ts';
import { forgetHere } from '../notices/index.ts';

interface HoldJ {
  company: string;
  name: string;
  why: 'last_admin' | 'agents';
  alone: boolean;
}

export function LeaveForGood() {
  const [open, show] = useState(false);
  return (
    <>
      <h2>{t('end_account')}</h2>
      <p>{t('end_account_tip')}</p>
      <Button onClick={() => show(true)}>{t('end_account_go')}</Button>
      {open && (
        <Dialog title={t('end_account')} onClose={() => show(false)}>
          <Leaving onClose={() => show(false)} />
        </Dialog>
      )}
    </>
  );
}

function Leaving({ onClose }: { onClose(): void }) {
  const go = useNavigate();
  const holds = useQuery({
    queryKey: ['holds'],
    queryFn: () => call<HoldJ[]>('GET', '/v1/me/holds'),
    staleTime: 0,
  });
  const leave = useMutation({
    mutationFn: async (password: string) => {
      await call('POST', '/v1/me/erase', { password });
      await forgetHere().catch(() => {});
    },
    onSuccess: async () => {
      drafts.forget();
      await go({ to: '/' });
      client.clear();
    },
  });
  if (!holds.data) return holds.error ? <FormError error={holds.error} /> : <Loading />;
  if (holds.data.length)
    return (
      <>
        <p>{t('account_held_tip')}</p>
        <div className="rl">
          {holds.data.map((h) => (
            <Link
              key={h.company}
              className="tl"
              to={h.why === 'agents' ? '/c/$company/teams' : '/c/$company/administration'}
              params={{ company: h.company }}
              search={h.why === 'agents' ? {} : { show: h.alone ? 'company' : 'members' }}
              onClick={onClose}
            >
              <span>
                <b>{h.name}</b>
                <i>
                  {t(h.why === 'agents' ? 'held_agents' : h.alone ? 'held_alone' : 'held_admin')}
                </i>
              </span>
              <Icon name="right" size={14} />
            </Link>
          ))}
        </div>
      </>
    );
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    leave.mutate(String(new FormData(e.currentTarget).get('password')));
  };
  return (
    <form className="ed" onSubmit={submit}>
      <p>{t('end_account_what')}</p>
      <Password label={t('password')} name="password" autoComplete="current-password" />
      <FormError error={leave.error} />
      <div className="row">
        <Button type="submit" kind="pri" busy={leave.isPending}>
          {t('end_account_yes')}
        </Button>
        <Button onClick={onClose}>{t('cancel')}</Button>
      </div>
    </form>
  );
}
