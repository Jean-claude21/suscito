import { Icon } from '@kete/ui';
import { useState } from 'react';
import { useCompany, useModels, useRead } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { type Given, useBecause } from './person.tsx';

interface Checked {
  yes: boolean;
  own: boolean;
  person: Given;
  agent: Given & { sees: boolean };
  others: string[];
}

/** If someone asks an agent about a page: yes or no, as it will really be, and why. */
export function Check() {
  const { me } = useCompany();
  const { people, agents, who } = useTeam();
  const { data: models = [] } = useModels();
  const because = useBecause();
  const [chosen, choose] = useState<{ person?: string; agent?: string; page?: string }>({});
  const person = chosen.person ?? people.find((p) => p.id !== me.id)?.id ?? me.id;
  const agent = chosen.agent ?? agents[0]?.id;
  const page = chosen.page ?? models[0]?.id;
  const { data } = useRead<Checked>(
    ['rights', 'check', person, agent, page],
    `/rights/check?person=${person}&agent=${agent}&page=${page}`,
    !!agent && !!page,
  );
  if (!agent || !page) return null;
  const names = {
    person: who(person)?.name ?? '',
    agent: who(agent)?.name ?? '',
    page: models.find((m) => m.id === page)?.name ?? '',
  };
  const answer = (d: Checked) => {
    if (d.yes) return `${t('check_yes', names)}${d.own ? ` ${t('check_own', names)}` : ''}`;
    if (d.agent.sees)
      return `${t('check_no', { who: names.person, page: names.page, why: because(d.person) })} ${t('check_says', names)}`;
    const why = d.agent.level === 'none' ? because(d.agent) : t('because_own_settings');
    const list = d.others.flatMap((id) => who(id)?.name ?? []).join(', ');
    return `${t('check_no', { who: names.agent, page: names.page, why })}${list ? ` ${t('check_others', { list })}` : ''}`;
  };
  const pick = (
    key: 'person' | 'agent' | 'page',
    label: string,
    value: string,
    list: { id: string; name: string }[],
  ) => (
    <label>
      {label}
      <select
        className="inp"
        value={value}
        onChange={(e) => choose({ ...chosen, [key]: e.target.value })}
      >
        {list.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <h2>{t('check_right')}</h2>
      <p className="tx">{t('check_right_tip')}</p>
      <div className="check">
        {pick('person', t('check_if'), person, people)}
        {pick('agent', t('check_asks'), agent, agents)}
        {pick('page', t('check_about'), page, models)}
      </div>
      <p className={`check-said ${data?.yes ? 'yes' : ''}`} role="status">
        {data && (
          <>
            <Icon name={data.yes ? 'check' : 'lock'} />
            <span>
              <b>{t(data.yes ? 'yes' : 'no')}</b> {answer(data)}
            </span>
          </>
        )}
      </p>
    </>
  );
}
