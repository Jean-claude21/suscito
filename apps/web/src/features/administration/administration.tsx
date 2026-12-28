import { Button, CopyLine, FormError, IconButton, Loading, PageHead, Seg, Sure } from '@kete/ui';
import { type FormEvent, useState } from 'react';
import { call, type Member, type Role, useCompany, useDo, useMembers } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { PersonFace } from '../../shared/face.tsx';
import { PersonRights, Rights } from '../rights/index.ts';
import { Apps } from '../apps/index.ts';
import { ReviewAll } from '../review/index.ts';
import { History } from '../base/index.ts';

const ROLES: Role[] = ['admin', 'member', 'reader'];

export function Administration() {
  const { mayManage } = useCompany();
  const [tab, setTab] = useState<'members' | 'rights' | 'agents' | 'apps' | 'journal'>('members');
  if (!mayManage) return <p className="empty">{t('error_not_allowed')}</p>;
  return (
    <>
      <PageHead title={t('nav_administration')} />
      <div className="sc">
        <div className="col w">
          <Seg
            name={t('nav_administration')}
            value={tab}
            onChange={setTab}
            options={[
              ['members', t('members')],
              ['rights', t('rights')],
              ['agents', t('agents')],
              ['apps', t('apps')],
              ['journal', t('journal')],
            ]}
          />
          {tab === 'members' ? (
            <Members />
          ) : tab === 'rights' ? (
            <Rights />
          ) : tab === 'agents' ? (
            <ReviewAll />
          ) : tab === 'apps' ? (
            <Apps />
          ) : (
            <>
              <p className="lead">{t('journal_tip')}</p>
              <History />
            </>
          )}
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
  if (!members) return <Loading />;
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
              <i>
                {m.replacedBy
                  ? t('replaced_by', {
                      name: members.find((o) => o.id === m.replacedBy)?.name ?? '',
                    })
                  : m.email}
              </i>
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
