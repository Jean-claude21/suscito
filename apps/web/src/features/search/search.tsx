import { Dialog, Icon, type IconName } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import {
  call,
  type CaseJ,
  type EntryJ,
  useBoards,
  useCases,
  useCompany,
  useKeptTalks,
  useModels,
  useMyTalks,
  useSaid,
} from '../../shared/api.ts';
import { type Key, t } from '../../i18n/index.ts';
import { excerpt, useSettled } from '../talks/index.ts';
import { useMay } from '../../shared/rights.ts';
import { CHANNEL, useTalkAs } from '../../shared/talks.tsx';
import { Face, useTeam } from '../../shared/team.tsx';

const PAGES = [
  ['today', 'home', 'nav_today'],
  ['talks', 'chat', 'nav_talks'],
  ['apps', 'box', 'nav_apps'],
  ['cases', 'folder', 'nav_cases'],
  ['teams', 'users', 'people_and_agents'],
  ['diagram', 'map', 'nav_organisation'],
  ['files', 'file', 'nav_files'],
  ['memory', 'brain', 'memory'],
  ['history', 'clock', 'nav_history'],
  ['connections', 'plug', 'nav_connections'],
  ['account', 'gear', 'your_account'],
  ['how', 'spark', 'how_suscito'],
] as const satisfies (readonly [string, IconName, Key])[];

/** Goes anywhere, or finds a record, from the keyboard. */
export function Search({ onClose }: { onClose(): void }) {
  const { id: company, path, mayManage, me } = useCompany();
  const team = useTeam();
  const cases = useCases('case');
  const { data: boards = [] } = useBoards();
  const { data: models = [] } = useModels();
  const { seesCases } = useMay();
  const go = useNavigate();
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const [records, setRecords] = useState<EntryJ[]>([]);
  const asked = useRef(0);
  const q = text.trim().toLowerCase();
  const words = useSettled(q);
  const said = useSaid(words).data;
  const as = useTalkAs();
  const kept = useKeptTalks().data ?? [];
  // An archived channel has left the bar: it is found here.
  const recent = useMyTalks().data?.pages.flat() ?? [];
  const talks = [...kept, ...recent.filter((c) => !kept.some((k) => k.id === c.id))];
  useEffect(() => {
    const mine = ++asked.current;
    if (q.length < 2) return setRecords([]);
    const wait = setTimeout(() => {
      call<EntryJ[]>('GET', `${path}/search?q=${encodeURIComponent(q)}`).then(
        // An older answer never replaces a newer one.
        (found) => mine === asked.current && setRecords(found),
        () => mine === asked.current && setRecords([]),
      );
    }, 180);
    return () => clearTimeout(wait);
  }, [q, path]);

  const all: CaseJ[] = cases.data?.pages.flat() ?? [];
  const holds = (s: string) => s.toLowerCase().includes(q);
  const places = [
    ...PAGES.filter(([page]) => page !== 'cases' || seesCases),
    ...(mayManage ? [['administration', 'shield', 'nav_administration'] as const] : []),
  ];
  const found = [
    ...places
      .filter(([, , key]) => holds(t(key)))
      .map(([place, icon, key]) => ({
        key: place as string,
        face: <Icon name={icon} />,
        text: t(key),
        what: t('page'),
        open: () => go({ to: `/c/$company/${place}`, params: { company } }),
      })),
    ...boards
      .filter((b) => holds(b.name))
      .map((b) => ({
        key: b.id,
        face: <Icon name="boards" />,
        text: b.name,
        what: t('a_board'),
        open: () => go({ to: '/c/$company/boards/$board', params: { company, board: b.id } }),
      })),
    ...models
      .filter((m) => holds(m.name))
      .map((m) => ({
        key: m.id,
        face: <Icon name="table" />,
        text: m.name,
        what: t('data_table'),
        open: () => go({ to: '/c/$company/base/$model', params: { company, model: m.id } }),
      })),
    ...team.teams
      .filter((g) => holds(g.definition.name))
      .map((g) => ({
        key: g.id,
        face: <Icon name="users" />,
        text: g.definition.name,
        what: t('team'),
        open: () => go({ to: '/c/$company/teams/$team', params: { company, team: g.id } }),
      })),
    ...(team.work?.projects ?? [])
      .filter((p) => holds(p.definition.name))
      .map((p) => ({
        key: p.id,
        face: <Icon name="flag" />,
        text: p.definition.name,
        what: t('project'),
        open: () => go({ to: '/c/$company/projects/$project', params: { company, project: p.id } }),
      })),
    ...talks
      .filter((c) => (c.channel || c.group) && holds(c.title))
      .map((c) => ({
        key: c.id,
        face: c.channel ? <Icon name={CHANNEL[c.channel]} /> : as(c).face(22),
        text: c.title,
        what: t(c.channel ? 'a_channel' : 'a_group'),
        open: () => go({ to: '/c/$company/talks/$talk', params: { company, talk: c.id } }),
      })),
    ...team.agents
      .filter((a) => holds(a.name))
      .map((a) => ({
        key: a.id,
        face: <Face who={a} size={22} />,
        text: a.name,
        what: t('agent'),
        open: () => go({ to: '/c/$company/agents/$agent', params: { company, agent: a.id } }),
      })),
    ...team.people
      .filter((p) => p.id !== me.id && holds(p.name))
      .map((p) => ({
        key: p.id,
        face: <Face who={p} size={22} />,
        text: p.name,
        what: t('person'),
        open: () => go({ to: '/c/$company/people/$person', params: { company, person: p.id } }),
      })),
    ...all
      .filter((c) => holds(c.title))
      .slice(0, 5)
      .map((c) => ({
        key: c.id,
        face: <Icon name="folder" />,
        text: c.title,
        what: t('case'),
        open: () => go({ to: '/c/$company/cases/$case', params: { company, case: c.id } }),
      })),
    ...records.map((r) => ({
      key: r.id,
      face: <Icon name="table" />,
      text: r.title,
      what: t('record'),
      open: () =>
        go({
          to: '/c/$company/base/$model/$record',
          params: { company, model: r.model, record: r.id },
        }),
    })),
  ].slice(0, 10);
  // What was said comes after what has a name.
  for (const m of words === q && q.length > 1 ? (said?.found.slice(0, 5) ?? []) : []) {
    const talk = said!.talks.find((c) => c.id === m.case);
    if (talk)
      found.push({
        key: m.id,
        face: <Face who={team.who(m.actor.id)} size={22} />,
        text: excerpt(m.text, q),
        what: as(talk).name,
        open: () =>
          go({
            to: '/c/$company/talks/$talk',
            params: { company, talk: m.case },
            search: { message: m.id, ...(m.thread && { thread: m.thread }) },
          }),
      });
  }
  const pick = (i: number) => {
    void found[i]?.open();
    onClose();
  };
  return (
    <Dialog title={t('search')} onClose={onClose}>
      <input
        className="inp"
        autoFocus
        role="combobox"
        aria-expanded
        aria-controls="found"
        aria-activedescendant={found[at] ? `found-${at}` : undefined}
        aria-label={t('search_or_go')}
        placeholder={t('search_or_go')}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setAt(Math.min(at + 1, found.length - 1));
          else if (e.key === 'ArrowUp') setAt(Math.max(at - 1, 0));
          else if (e.key === 'Enter') pick(at);
          else return;
          e.preventDefault();
        }}
      />
      <div className="pr" id="found" role="listbox" aria-label={t('search')}>
        {found.map((f, i) => (
          <button
            key={f.key}
            id={`found-${i}`}
            type="button"
            role="option"
            aria-selected={i === at}
            className={i === at ? 'on' : ''}
            tabIndex={-1}
            onClick={() => pick(i)}
          >
            {f.face}
            <span>{f.text}</span>
            <i>{f.what}</i>
          </button>
        ))}
        {!found.length && <p className="tx">{t('nothing_found')}</p>}
      </div>
    </Dialog>
  );
}
