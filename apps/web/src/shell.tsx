import { Dialog, Icon, IconButton, type IconName } from '@kete/ui';
import { Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { call, type CaseJ, type EntryJ, useCases, useCompany, useRequests } from './shared/api.ts';
import { currentLocale, type Key, setLocale, t } from './i18n/index.ts';
import { SeenAsBar } from './features/rights/index.ts';
import { useMay } from './shared/rights.ts';
import { CallBar } from './features/calls/index.ts';
import { useLed } from './features/notices/index.ts';
import { keep } from './shared/keep.ts';
import { useLive } from './shared/live.ts';
import { Face, moodText, useTeam, type Who } from './shared/team.tsx';
import { useUnread } from './shared/talks.tsx';
import { Mark } from './shared/mark.tsx';

type Page = readonly [string, IconName, Key];
/** Three needs: talk to one another, work, know. */
const TALK = [
  ['today', 'home', 'nav_today'],
  ['talks', 'chat', 'nav_talks'],
] as const satisfies Page[];
const WORK = [
  ['boards', 'boards', 'nav_boards'],
  ['base', 'table', 'nav_base'],
  ['cases', 'folder', 'nav_cases'],
] as const satisfies Page[];
const KNOW = [
  ['files', 'image', 'nav_files'],
  ['memory', 'brain', 'memory'],
  ['diagram', 'map', 'nav_diagram'],
] as const satisfies Page[];
const NAV = [...TALK, ...WORK, ...KNOW];
/** What a thumb reaches first. The rest is one step further. */
const DOCK = NAV.filter(([place]) => ['today', 'talks', 'boards', 'base'].includes(place));
type Place = (typeof NAV)[number][0] | 'teams' | 'connections' | 'administration' | 'account';

/** French or English, at the top of every page. `saved`: also kept in the account. */
export function LocaleSwitch({ saved }: { saved?: boolean }) {
  const now = currentLocale();
  return (
    <div className="seg sm" role="group" aria-label={t('language')}>
      {(['fr', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          className={l === now ? 'on' : ''}
          aria-pressed={l === now}
          aria-label={l === 'fr' ? 'Français' : 'English'}
          onClick={() => {
            setLocale(l);
            if (saved) void call('POST', '/v1/me/locale', { locale: l });
          }}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
export function ThemeSwitch() {
  const [dark, set] = useState(document.documentElement.dataset.theme === 'dark');
  return (
    <IconButton
      icon={dark ? 'sun' : 'moon'}
      name={t(dark ? 'theme_light' : 'theme_dark')}
      onClick={() => {
        const next = dark ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        keep('theme', next);
        set(!dark);
      }}
    />
  );
}

export function Shell() {
  const { id: company, name, me, mayManage, role } = useCompany();
  const team = useTeam();
  const { seesCases } = useMay();
  const { data: requests } = useRequests();
  const unread = useUnread();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const at = path.split('/')[3] ?? '';
  const [finding, find] = useState(false);
  const [more, setMore] = useState(false);
  useLive(company);
  useLed();
  useEffect(() => keep('company', company), [company]);
  useEffect(() => setMore(false), [path]);
  useEffect(() => {
    const open = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        find(true);
      }
    };
    addEventListener('keydown', open);
    return () => removeEventListener('keydown', open);
  }, []);

  const mine = requests?.filter((r) => r.person === me.id).length ?? 0;
  const to = (place: Place) => ({ to: `/c/$company/${place}` as const, params: { company } });
  const current = (place: Place) =>
    at === place || (place === 'teams' && ['agents', 'people'].includes(at));
  const nav = (place: Place, icon: IconName, key: Key, big = false) => (
    <Link
      key={place}
      {...to(place)}
      className={`${big ? '' : 'nv '}${current(place) ? 'on' : ''}`}
      aria-current={current(place) ? 'page' : undefined}
      aria-label={big && place === 'boards' ? t(key) : undefined}
    >
      <Icon name={icon} size={big ? 19 : 16} />
      <span>{t(big && place === 'boards' ? 'nav_boards_short' : key)}</span>
      {place === 'talks' && unread.talks > 0 && (
        <em aria-label={t('n_talks_unread', { n: unread.talks })}>{unread.talks}</em>
      )}
      {place === 'today' && mine > 0 && <em aria-label={t('n_decisions', { n: mine })}>{mine}</em>}
    </Link>
  );
  /** What is said to them and not read, or what they do now. */
  const now = (id: string, else_: ReactNode) => {
    const n = unread.with(id);
    return n ? <em aria-label={t('n_unread', { n })}>{n}</em> : else_;
  };
  const agentLink = (w: Who) => (
    <Link
      key={w.id}
      className={`nv ac ${path.endsWith(w.id) ? 'on' : ''}`}
      to="/c/$company/agents/$agent"
      params={{ company, agent: w.id }}
    >
      <Face who={w} size={22} />
      <span>{w.name}</span>
      {now(w.id, <i className={w.kind === 'agent' ? `m-${w.mood}` : ''}>{moodText(w)}</i>)}
    </Link>
  );
  const rest: ReactNode = (
    <>
      {nav('connections', 'plug', 'nav_connections')}
      {mayManage && nav('administration', 'shield', 'nav_administration')}
    </>
  );

  return (
    <div className="app">
      <a className="skip" href="#main">
        {t('skip_to_content')}
      </a>
      <aside id="side">
        <Link className="brand" {...to('today')} aria-label={t('home')}>
          <Mark />
          <b>Suscito</b>
        </Link>
        <Link className="co" to="/start">
          <span>
            <b>{name}</b>
            <i>{t(`role_${role}`)}</i>
          </span>
          <Icon name="down" size={14} />
        </Link>
        <nav aria-label={t('main_menu')}>
          {TALK.map(([place, icon, key]) => nav(place, icon, key))}
        </nav>
        <h2 className="sh">
          <Link {...to('teams')} aria-current={at === 'teams' ? 'page' : undefined}>
            {t('nav_teams')}
          </Link>
          {mayManage && (
            <Link
              className="ib sm"
              to="/c/$company/agents/$agent"
              params={{ company, agent: 'new' }}
              aria-label={t('new_agent')}
              title={t('new_agent')}
            >
              <Icon name="plus" size={14} />
            </Link>
          )}
        </h2>
        <div className="sl">
          {team.teams.map((g) => (
            <div key={g.id} className="grp">
              <Link
                className={`nv ${path.endsWith(g.id) ? 'on' : ''}`}
                to="/c/$company/teams/$team"
                params={{ company, team: g.id }}
              >
                <Icon name="users" />
                <span>{g.definition.name}</span>
                {now(g.id, null)}
              </Link>
              {team.agents.filter((a) => team.isIn(g, a.id)).map(agentLink)}
            </div>
          ))}
          {team.agents.filter((a) => !team.teams.some((g) => team.isIn(g, a.id))).map(agentLink)}
          {team.people.map((w) =>
            w.id === me.id ? (
              <div key={w.id} className="nv ac">
                <Face who={w} size={22} />
                <span>{w.name}</span>
                <i>{moodText(w)}</i>
              </div>
            ) : (
              <Link
                key={w.id}
                className={`nv ac ${path.endsWith(w.id) ? 'on' : ''}`}
                to="/c/$company/people/$person"
                params={{ company, person: w.id }}
              >
                <Face who={w} size={22} />
                <span>{w.name}</span>
                {now(w.id, <i>{moodText(w)}</i>)}
              </Link>
            ),
          )}
        </div>
        {(
          [
            ['nav_work', WORK],
            ['nav_know', KNOW],
          ] as const
        ).map(([title, pages]) => (
          <nav key={title} aria-labelledby={title}>
            <h2 className="sh" id={title}>
              {t(title)}
            </h2>
            {pages.map(
              ([place, icon, key]) => (place !== 'cases' || seesCases) && nav(place, icon, key),
            )}
          </nav>
        ))}
        <nav className="low" aria-label={t('settings')}>
          {rest}
        </nav>
      </aside>
      <header id="top">
        <Link className="brand mob" {...to('today')} aria-label={t('home')}>
          <Mark />
          <b>{name}</b>
        </Link>
        <button
          type="button"
          className="srch"
          onClick={() => find(true)}
          aria-label={t('search_or_go')}
        >
          <Icon name="search" />
          <i>{t('search_or_go')}</i>
          <kbd>Ctrl K</kbd>
        </button>
        <div className="tr">
          <LocaleSwitch saved />
          <ThemeSwitch />
          <Link
            className="ib"
            {...to('account')}
            aria-label={t('your_account')}
            title={t('your_account')}
          >
            <Face who={team.who(me.id)} size={26} />
          </Link>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <SeenAsBar />
        <CallBar />
        <Outlet />
      </main>
      <nav id="dock" aria-label={t('main_menu')}>
        {DOCK.map(([place, icon, key]) => nav(place, icon, key, true))}
        <button
          type="button"
          aria-expanded={more}
          className={more ? 'on' : ''}
          onClick={() => setMore(!more)}
        >
          <Icon name="menu" size={19} />
          <span>{t('more')}</span>
        </button>
        {more && (
          <div className="menu" onKeyDown={(e) => e.key === 'Escape' && setMore(false)}>
            {nav('teams', 'users', 'nav_teams')}
            {NAV.filter((n) => !DOCK.includes(n) && (n[0] !== 'cases' || seesCases)).map(
              ([place, icon, key]) => nav(place, icon, key),
            )}
            {rest}
            <Link className="nv" to="/start">
              <Icon name="folder" />
              <span>{t('your_companies')}</span>
            </Link>
          </div>
        )}
      </nav>
      {finding && <Search onClose={() => find(false)} />}
    </div>
  );
}

/** Goes anywhere, or finds a record, from the keyboard. */
function Search({ onClose }: { onClose(): void }) {
  const { id: company, path, mayManage, me } = useCompany();
  const team = useTeam();
  const cases = useCases('case');
  const { seesCases } = useMay();
  const go = useNavigate();
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const [records, setRecords] = useState<EntryJ[]>([]);
  const asked = useRef(0);
  const q = text.trim().toLowerCase();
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
    ...NAV.filter(([place]) => place !== 'cases' || seesCases).map(
      ([place, icon, key]) => [place, icon, key] as const,
    ),
    ['teams', 'users', 'nav_teams'] as const,
    ['connections', 'plug', 'nav_connections'] as const,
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
    ...team.teams
      .filter((g) => holds(g.definition.name))
      .map((g) => ({
        key: g.id,
        face: <Icon name="users" />,
        text: g.definition.name,
        what: t('team'),
        open: () => go({ to: '/c/$company/teams/$team', params: { company, team: g.id } }),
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
