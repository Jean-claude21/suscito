import { Markdown, Button, Dialog, Field, FormError, Icon, IconButton, Part } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { type TeamJ, useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { isUnder, useTeamSave, WhoLink } from '../teams/index.ts';
import type { Gift } from './drawing.ts';
import { Given } from './who.tsx';

/** A team beside the drawing: where it stands, what it receives and what it gives. */
export function TeamPanel({
  team,
  gifts,
  onClose,
}: {
  team: TeamJ;
  gifts: Gift[];
  onClose(): void;
}) {
  const { id: company, mayManage } = useCompany();
  const { teams, all, isIn, who } = useTeam();
  const [linking, link] = useState(false);
  const save = useTeamSave();
  const { name, purpose, lead, roles } = team.definition;
  const nameOf = (id: string) => teams.find((g) => g.id === id)!.definition.name;
  const above = teams.filter((g) => !isUnder(teams, g.id, team.id));
  const parent = teams.find((g) => g.id === team.parent);
  const leader = who(lead);
  const put = (next: { parent?: string | null; lead?: string | null }) =>
    save.mutate({
      id: team.id,
      definition: { ...team.definition, ...('lead' in next && { lead: next.lead ?? null }) },
      ...('parent' in next && { parent: next.parent ?? null }),
    });
  const passing = (way: 'from' | 'to') => {
    const list = gifts.filter((g) => g[way] === team.id);
    const other = way === 'from' ? 'to' : 'from';
    return (
      <>
        <h4>{t(way === 'from' ? 'it_gives' : 'it_receives')}</h4>
        {list.map((g) => (
          <p key={g[other]} className="org-ex">
            <span className="fact">
              <Given what={g.what} />
            </span>
            <span className="tx">
              {t(way === 'from' ? 'to_team' : 'of_team', { name: nameOf(g[other]) })}
            </span>
          </p>
        ))}
        {!list.length && (
          <p className="tx">{t(way === 'from' ? 'gives_nothing' : 'receives_nothing')}</p>
        )}
      </>
    );
  };
  return (
    <aside className="sp org-p" aria-label={name}>
      <header>
        <h2>{name}</h2>
        <IconButton icon="x" name={t('close')} onClick={onClose} />
      </header>
      {purpose && <Markdown text={purpose} hand />}
      {mayManage ? (
        <>
          <Field label={t('team_above')} help={t('org_follows')}>
            <select
              className="inp"
              value={team.parent ?? ''}
              disabled={save.isPending}
              onChange={(e) => put({ parent: e.target.value || null })}
            >
              <option value="">{t('no_team_above')}</option>
              {above.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.definition.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('leads')}>
            <select
              className="inp"
              value={lead ?? ''}
              disabled={save.isPending}
              onChange={(e) => put({ lead: e.target.value || null })}
            >
              <option value="">{t('no_lead')}</option>
              {all
                .filter((w) => isIn(team, w.id))
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
            </select>
          </Field>
          <FormError error={save.error} />
        </>
      ) : (
        <>
          {leader && (
            <p className="org-ex">
              <Face who={leader} size={22} />
              <span>
                <WhoLink who={leader} />, {t('leads').toLowerCase()}
              </span>
            </p>
          )}
          {parent && (
            <p>
              {t('depends_on')} {parent.definition.name}
            </p>
          )}
        </>
      )}
      <Part
        title={t('exchanges')}
        action={
          mayManage &&
          teams.length > 1 && (
            <IconButton small icon="plus" name={t('link_team')} onClick={() => link(true)} />
          )
        }
      >
        {passing('to')}
        {passing('from')}
      </Part>
      {roles.length > 0 && (
        <Part title={t('team_roles')} count={roles.length}>
          <ul className="org-rs">
            {roles.map((r) => {
              const holder = who(r.who);
              return (
                <li key={r.id}>
                  <Face who={holder} size={26} />
                  <span>
                    <b>{r.name}</b>
                    <i>{holder ? <WhoLink who={holder} /> : t('role_free')}</i>
                  </span>
                </li>
              );
            })}
          </ul>
        </Part>
      )}
      <Link
        className="btn"
        to="/c/$company/teams/$team"
        params={{ company, team: team.id }}
        search={{ show: 'about' }}
      >
        <Icon name="users" size={15} />
        <span>{t('open_team')}</span>
      </Link>
      {linking && <LinkForm team={team} onClose={() => link(false)} />}
    </aside>
  );
}

/** A link is not a line: it is work that passes. What it needs is written on the next page. */
function LinkForm({ team, onClose }: { team: TeamJ; onClose(): void }) {
  const { id: company } = useCompany();
  const { teams, work, factName } = useTeam();
  const go = useNavigate();
  const { name } = team.definition;
  const others = teams.filter((g) => g.id !== team.id && g.definition.members.length > 0);
  const given = [
    ...new Set(
      work!.attributions.filter((a) => a.team === team.id).map((a) => a.definition.result.fact),
    ),
  ];
  const [fact, setFact] = useState(given[0] ?? '');
  const [to, setTo] = useState(others[0]?.id ?? '');
  const open = (search: { team: string; wakes?: string }) =>
    void go({
      to: '/c/$company/diagram/$attribution',
      params: { company, attribution: 'new' },
      search,
    });
  return (
    <Dialog title={t('link_team_of', { name })} onClose={onClose}>
      <form
        className="edit"
        onSubmit={(e) => {
          e.preventDefault();
          open(given.length ? { team: to, wakes: fact } : { team: team.id });
        }}
      >
        <p className="tx">{t(given.length ? 'link_tip' : 'link_nothing', { name })}</p>
        {given.length > 0 && (
          <>
            <Field label={t('link_gives', { name })}>
              <select className="inp" value={fact} onChange={(e) => setFact(e.target.value)}>
                {given.map((f) => (
                  <option key={f} value={f}>
                    {factName(f)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('link_to')}>
              <select className="inp" value={to} onChange={(e) => setTo(e.target.value)}>
                {others.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.definition.name}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
        <div className="row">
          <Button type="submit" kind="pri" disabled={given.length > 0 && !to}>
            {t(given.length ? 'link_go' : 'give_attribution')}
          </Button>
          <Button onClick={onClose}>{t('cancel')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
