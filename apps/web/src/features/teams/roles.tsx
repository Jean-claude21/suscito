import { Field, Icon, IconButton, Part } from '@kete/ui';
import type { TeamDefinition } from '@kete/work';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { type AttributionJ, type TeamJ, useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam, type Who } from '../../shared/team.tsx';
import { AttributionLine, Editing } from '../agents/index.ts';
import { WhoLink } from './member.tsx';

type Role = TeamDefinition['roles'][number];
export type SaveTeam = (next: Partial<TeamDefinition>) => Promise<unknown>;

/** The places of a team: who holds each one, and what it answers for. */
export function Roles({
  team,
  held,
  save,
  may,
}: {
  team: TeamJ;
  held: AttributionJ[];
  save: SaveTeam;
  /** Change the places, and who holds them. */
  may: boolean;
}) {
  const { mayManage } = useCompany();
  const { who } = useTeam();
  const [open, setOpen] = useState<Role | 'new' | null>(null);
  const { roles, lead } = team.definition;
  return (
    <Part
      level="h2"
      title={t('team_roles')}
      count={roles.length}
      action={
        may && <IconButton small icon="plus" name={t('add_role')} onClick={() => setOpen('new')} />
      }
    >
      {roles.length ? (
        <ul className="roles">
          {roles.map((r) => {
            const holder = who(r.who);
            const its = held.filter((a) => a.role === r.id);
            return (
              <li key={r.id}>
                <Face who={holder} size={36} />
                <div className="role-who">
                  <b>{r.name}</b>
                  <span>
                    {holder ? <WhoLink who={holder} /> : t('role_free')}
                    {holder && lead === holder.id && `, ${t('leads').toLowerCase()}`}
                  </span>
                  {r.does && <p className="tx">{r.does}</p>}
                </div>
                <div className="role-do">
                  {its.length ? (
                    its.map((a) => <AttributionLine key={a.id} of={a} />)
                  ) : (
                    <p className="tx">{t('role_no_attribution')}</p>
                  )}
                </div>
                {may && (
                  <span className="role-acts">
                    {mayManage && holder && <GiveLink team={team.id} role={r.id} who={holder} />}
                    <IconButton
                      small
                      icon="pen"
                      name={t('change_named', { name: r.name })}
                      onClick={() => setOpen(r)}
                    />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="tx">{t('no_role')}</p>
      )}
      {open && (
        <RoleForm
          role={open === 'new' ? undefined : open}
          team={team}
          held={held}
          save={save}
          onClose={() => setOpen(null)}
        />
      )}
    </Part>
  );
}

/** Gives something to answer for, with its place already chosen. */
export function GiveLink({ team, role, who }: { team: string; role?: string; who?: Who }) {
  const { id: company } = useCompany();
  return (
    <Link
      className="ib sm"
      to="/c/$company/diagram/$attribution"
      params={{ company, attribution: 'new' }}
      search={{ team, ...(role && { role }), ...(who && { who: who.id }) }}
      aria-label={t('give_attribution')}
      title={t('give_attribution')}
    >
      <Icon name="plus" size={14} />
    </Link>
  );
}

function RoleForm({
  role,
  team,
  held,
  save,
  onClose,
}: {
  role: Role | undefined;
  team: TeamJ;
  held: AttributionJ[];
  save: SaveTeam;
  onClose(): void;
}) {
  const { all } = useTeam();
  const { mayManage } = useCompany();
  const [name, setName] = useState(role?.name ?? '');
  const [does, setDoes] = useState(role?.does ?? '');
  const [who, setWho] = useState(role?.who ?? '');
  const { roles, members } = team.definition;
  const moves = role ? held.filter((a) => a.role === role.id).length : 0;
  const chosen = all.find((w) => w.id === who);
  const put = (next: Role[]) =>
    save({
      roles: next,
      // Whoever is given a role comes into the team.
      members:
        !chosen || members.some((m) => m.id === who)
          ? members
          : [...members, { kind: chosen.kind, id: chosen.id }],
    });
  return (
    <Editing
      title={role?.name ?? t('new_role')}
      onClose={onClose}
      may
      ready={!!name.trim()}
      onSave={() => {
        const next = { id: role?.id ?? crypto.randomUUID(), name, does, who: who || null };
        return put(role ? roles.map((r) => (r.id === role.id ? next : r)) : [...roles, next]);
      }}
      onRemove={role && (() => save({ roles: roles.filter((r) => r.id !== role.id) }))}
    >
      <Field label={t('role_name')}>
        <input
          className="inp"
          required
          maxLength={60}
          placeholder={t('role_name_ex')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label={t('role_does')}>
        <textarea
          className="inp"
          rows={3}
          maxLength={1000}
          value={does}
          onChange={(e) => setDoes(e.target.value)}
        />
      </Field>
      <Field label={t('role_who')} help={t(mayManage ? 'role_who_tip' : 'role_who_lead_tip')}>
        <select className="inp" value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">{t('role_free')}</option>
          {(mayManage ? all : all.filter((w) => members.some((m) => m.id === w.id))).map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
              {members.some((m) => m.id === w.id) ? '' : ` (${t('will_join')})`}
            </option>
          ))}
        </select>
      </Field>
      {moves > 0 && who !== (role?.who ?? '') && chosen && (
        <p className="tx">{t('role_moves', { n: moves, name: chosen.name })}</p>
      )}
    </Editing>
  );
}
