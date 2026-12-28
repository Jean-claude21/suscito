import { Icon } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { type CaseJ, useCases, useCompany, useMyTalks } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTalkAs } from '../../shared/talks.tsx';
import { moodText, useTeam, type Who } from '../../shared/team.tsx';
import { Line, Set, useOn } from './line.tsx';
import { type Row, useRows } from './pins.ts';
import { useHere } from './places.ts';

type Tab = 'groups' | 'direct';

/** Those one speaks with: together, or one by one. */
export function InTalks() {
  const { id: company, mayWork, me } = useCompany();
  const { teams, isIn, agents, people } = useTeam();
  const talks = useMyTalks();
  const all = talks.data?.pages.flat() ?? [];
  const rows = useRows();
  const as = useTalkAs();
  const { page, which } = useHere();
  const open = all.find((c) => c.id === which);
  const alone = page === 'agents' || page === 'people' || (!!open && as(open).kind !== 'group');
  const here: Tab | undefined =
    page === 'talks' && !open
      ? undefined
      : alone && !open?.team && !open?.record
        ? 'direct'
        : 'groups';
  // The bar follows the page; one may still look at the other list from there.
  const [chosen, choose] = useState<Tab | null>(null);
  useEffect(() => choose(null), [here, which]);

  const kinds = all.map((c) => [as(c).kind, c] as const);
  const of = (kind: string) => kinds.filter(([k]) => k === kind).map(([, c]) => rows.talk(c));
  const mine = teams.filter((g) => isIn(g, me.id)).flatMap((g) => rows.team(g.id) ?? []);
  const groups = of('group');
  const records = of('record');
  const with_ = (list: Who[]) => list.filter((w) => w.id !== me.id).map((w) => rows.one(w));
  const direct = { agents: with_(agents), people: with_(people) };
  const unread = (list: Row[]) => list.filter((r) => r.n).length;
  const tabs: [Tab, string, number][] = [
    ['groups', t('groups'), unread([...mine, ...groups, ...records])],
    ['direct', t('direct'), unread([...direct.agents, ...direct.people])],
  ];
  /** Nothing is open: the list where something waits, or is. */
  const usual =
    !tabs[0]![2] && (tabs[1]![2] || !(mine.length + groups.length + records.length))
      ? 'direct'
      : 'groups';
  const tab = chosen ?? here ?? usual;
  const add = mayWork && (
    <Link
      className="ib sm"
      to="/c/$company/talks/$talk"
      params={{ company, talk: 'new' }}
      aria-label={t('new_talk')}
      title={t('new_talk')}
    >
      <Icon name="plus" size={14} />
    </Link>
  );
  return (
    <>
      <div className="seg sm" role="group" aria-label={t('nav_talks')}>
        {tabs.map(([key, name, n]) => (
          <button
            key={key}
            type="button"
            className={key === tab ? 'on' : ''}
            aria-pressed={key === tab}
            onClick={() => choose(key)}
          >
            {name}
            {n > 0 && <em aria-label={t('n_talks_unread', { n })}>{n}</em>}
          </button>
        ))}
      </div>
      <div className="in2">
        {tab === 'groups' ? (
          <>
            {mine.length > 0 && <Lines title={t('nav_teams')} rows={mine} />}
            <Set title={t('groups')} add={add}>
              {groups.map((row) => (
                <Line key={row.to} row={row} star />
              ))}
              {!groups.length && talks.data && <p className="tx">{t('no_group')}</p>}
            </Set>
            {records.length > 0 && <Lines title={t('on_records')} rows={records} />}
            {talks.hasNextPage && (
              <button
                type="button"
                className="nv"
                disabled={talks.isFetchingNextPage}
                onClick={() => void talks.fetchNextPage()}
              >
                <span>{t('older')}</span>
              </button>
            )}
          </>
        ) : (
          <>
            {direct.agents.length > 0 && (
              <Set title={t('agents')}>
                {agents.map((agent, i) => (
                  <WithAgent
                    key={agent.id}
                    agent={agent}
                    row={direct.agents[i]!}
                    talk={open?.agent === agent.id ? open : undefined}
                  />
                ))}
              </Set>
            )}
            {direct.people.length > 0 && <Lines title={t('people')} rows={direct.people} />}
            {!direct.agents.length && !direct.people.length && (
              <p className="tx">{t('nobody_yet')}</p>
            )}
          </>
        )}
      </div>
    </>
  );
}

const Lines = ({ title, rows }: { title: string; rows: Row[] }) => (
  <Set title={title}>
    {rows.map((row) => (
      <Line key={row.to} row={row} star />
    ))}
  </Set>
);

/** An agent; while one is with it, the conversations one had. */
function WithAgent({ agent, row, talk }: { agent: Who; row: Row; talk: CaseJ | undefined }) {
  const on = useOn()(row.to) || !!talk;
  return (
    <>
      <Line row={row} on={on} star>
        {agent.kind === 'agent' && agent.mood !== 'sleep' && (
          <i className={`m-${agent.mood}`}>{moodText(agent)}</i>
        )}
      </Line>
      {on && <Past agent={agent.id} to={row.to} open={talk?.id} />}
    </>
  );
}
const FEW = 6;
function Past({ agent, to, open }: { agent: string; to: string; open: string | undefined }) {
  const { me } = useCompany();
  const { search } = useHere();
  const [more, setMore] = useState(false);
  const { data } = useCases('talk', [agent]);
  const had =
    data?.pages.flat().filter((c) => c.agent === agent && c.members.some((m) => m.id === me.id)) ??
    [];
  if (had.length < 2) return null;
  const now = open ?? search.talk;
  return (
    <div className="under">
      {had.slice(0, more ? undefined : FEW).map((c) => (
        <Link
          key={c.id}
          className={`nv ${c.id === now ? 'on' : ''}`}
          to={to as '/'}
          search={{ talk: c.id } as never}
          aria-current={c.id === now ? 'true' : undefined}
        >
          <span>{c.title}</span>
          {c.unread > 0 && <em aria-label={t('n_unread', { n: c.unread })}>{c.unread}</em>}
        </Link>
      ))}
      {had.length > FEW && !more && (
        <button type="button" className="nv" onClick={() => setMore(true)}>
          <span>{t('older')}</span>
        </button>
      )}
    </div>
  );
}
