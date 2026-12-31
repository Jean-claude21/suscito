import { Button, CopyLine, FormError, IconButton, Loading, PageHead, Sure } from '@kete/ui';
import { useSearch } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { call, type Member, type Role, useCompany, useDo, useMembers } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { PersonFace } from '../../shared/face.tsx';
import { PersonRights, Rights } from '../rights/index.ts';
import { AllTables } from '../setup/index.ts';
import { Caps } from '../caps/index.ts';
import { ReviewAll } from '../review/index.ts';
import { AwayDialog, useAbsences, useAbsenceText } from '../absences/index.ts';
import { ADMIN_PAGES } from './pages.ts';
import { TheCompany } from './the-company.tsx';

const ROLES: Role[] = ['admin', 'member', 'reader'];

type Show = Exclude<(typeof ADMIN_PAGES)[number][0], 'connections'>;

export function Administration() {
  const { mayManage } = useCompany();
  const { show: asked } = useSearch({ strict: false }) as { show?: Show };
  if (!mayManage) return <p className="empty">{t('error_not_allowed')}</p>;
  // An address cut short or out of date opens the first page, never an empty one.
  const [show, , name] = ADMIN_PAGES.find(([page]) => page === asked) ?? ADMIN_PAGES[0];
  return (
    <>
      <PageHead title={t(name)} />
      <div className="sc">
        <div className="col w">
          {show === 'members' ? (
            <Members />
          ) : show === 'rights' ? (
            <Rights />
          ) : show === 'agents' ? (
            <>
              <h2>{t('caps')}</h2>
              <Caps />
              <h2>{t('caps_how')}</h2>
              <ReviewAll />
            </>
          ) : show === 'tables' ? (
            <AllTables />
          ) : show === 'company' ? (
            <TheCompany />
          ) : null}
        </div>
      </div>
    </>
  );
}

function Members() {
  const { me } = useCompany();
  const { data: members } = useMembers();
  const [looked, look] = useState<string | null>(null);
  const [leaving, leave] = useState<Member | null>(null);
  const [role, setRole] = useState<Role>('member');
  const [invited, setInvited] = useState({ email: '', link: '' });
  const set = useDo<{ id: string; role: Role }>(
    (path, { id, role }) => call('POST', `${path}/members/${id}`, { role }),
    { then: ['members'] },
  );
  const remove = useDo<string>((path, id) => call('DELETE', `${path}/members/${id}`), {
    then: ['members'],
  });
  const invite = useDo<{ email: string; role: Role }, { link: string }>(
    (path, who) => call('POST', `${path}/members`, who),
    { quiet: true },
  );
  const { data: absences } = useAbsences();
  const said = useAbsenceText();
  const [away, setAway] = useState<Member | null>(null);
  if (!members) return <Loading />;
  const awayText = (id: string) => {
    const now = absences?.find((a) => a.person === id);
    return now && said(now, members.find((o) => o.id === now.standIn)?.name ?? '');
  };
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const email = String(new FormData(form).get('email'));
    invite.mutate(
      { email, role },
      { onSuccess: ({ link }) => (setInvited({ email, link }), form.reset()) },
    );
  };
  return (
    <>
      <div className="rl">
        {members.map((m) => (
          <div key={m.id} className="tl">
            <PersonFace name={m.name} />
            <span>
              <b>{m.name}</b>
              <i>{awayText(m.id) ?? m.email}</i>
            </span>
            <select
              className="inp"
              aria-label={t('role_of', { name: m.name })}
              value={m.role}
              disabled={set.isPending}
              onChange={(e) => set.mutate({ id: m.id, role: e.target.value as Role })}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(`role_${r}`)}
                </option>
              ))}
            </select>
            <IconButton
              icon="eye"
              name={t('what_sees', { name: m.name })}
              onClick={() => look(m.id)}
            />
            <IconButton
              icon="calendar"
              name={t('absence_of', { name: m.name })}
              onClick={() => setAway(m)}
            />
            {m.id !== me.id ? (
              <IconButton
                icon="trash"
                name={t('remove_member', { name: m.name })}
                onClick={() => leave(m)}
              />
            ) : (
              <span className="ib" />
            )}
          </div>
        ))}
      </div>
      <dl className="roles">
        {ROLES.map((r) => (
          <div key={r}>
            <dt>{t(`role_${r}`)}</dt>
            <dd>{t(`role_${r}_tip`)}</dd>
          </div>
        ))}
      </dl>
      <h2>{t('invite')}</h2>
      <form className="cp one" onSubmit={send}>
        <input
          name="email"
          type="email"
          required
          maxLength={254}
          placeholder={t('email_to_invite')}
          aria-label={t('email_to_invite')}
        />
        <select
          aria-label={t('role')}
          value={role}
          onChange={(e) => setRole(e.target.value as Role)}
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {t(`role_${r}`)}
            </option>
          ))}
        </select>
        <Button type="submit" busy={invite.isPending}>
          {t('invite')}
        </Button>
      </form>
      <FormError error={invite.error} />
      {invited.link && (
        <div className="how" role="status">
          <p>{t('invited', { email: invited.email })}</p>
          <CopyLine name={t('invite_link')} value={invited.link} />
        </div>
      )}
      {away && <AwayDialog person={away.id} name={away.name} onClose={() => setAway(null)} />}
      {looked && <PersonRights id={looked} onClose={() => look(null)} />}
      {leaving && (
        <Sure
          title={t('remove_member', { name: leaving.name })}
          text={t('remove_member_tip')}
          action={t('remove')}
          onYes={() => remove.mutate(leaving.id)}
          onClose={() => leave(null)}
        />
      )}
    </>
  );
}
