import { Icon, IconButton } from '@kete/ui';
import { Link, Outlet } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { call, useCompany } from './shared/api.ts';
import { currentLocale, setLocale, t } from './i18n/index.ts';
import { SeenAsBar } from './features/rights/index.ts';
import { CallBar } from './features/calls/index.ts';
import { Dock, FirstBar, SecondBar, useHere, useRemember } from './features/menu/index.ts';
import { useLed } from './features/notices/index.ts';
import { Search } from './features/search/index.ts';
import { keep, keptHere } from './shared/keep.ts';
import { useLive } from './shared/live.ts';
import { Face, useTeam } from './shared/team.tsx';
import { Mark } from './shared/mark.tsx';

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

const NAMES = {
  talks: 'nav_talks',
  apps: 'nav_apps',
  company: 'nav_company',
  administration: 'nav_administration',
} as const;

/** Two bars: where one is, and what there is there. Then the page. */
export function Shell() {
  const { id: company, name, me } = useCompany();
  const team = useTeam();
  const { place, list, page } = useHere();
  const [finding, find] = useState(false);
  const [folded, fold] = useState(keptHere('bar') === 'folded');
  useLive(company);
  useLed();
  useRemember(company);
  useEffect(() => keep('company', company), [company]);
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
  const second = place && place !== 'today' ? place : undefined;
  return (
    <div className="app">
      <a className="skip" href="#main">
        {t('skip_to_content')}
      </a>
      <FirstBar />
      <header id="top">
        {/* On a phone: back to the list one came from, or the company. */}
        {second && !list ? (
          <Link className="brand mob" to={`/c/${company}/${second}` as '/'}>
            <Icon name="left" />
            <b>{t(NAMES[second])}</b>
          </Link>
        ) : (
          <Link
            className="brand mob"
            to="/c/$company/today"
            params={{ company }}
            aria-label={`${name}, ${t('home')}`}
          >
            <Mark />
            <b>{name}</b>
          </Link>
        )}
        <IconButton
          icon="panel"
          name={t(folded ? 'show_bar' : 'hide_bar')}
          className="fold"
          aria-expanded={!folded}
          aria-controls="second"
          disabled={!second}
          onClick={() => {
            keep('bar', folded ? 'open' : 'folded');
            fold(!folded);
          }}
        />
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
            to="/c/$company/account"
            params={{ company }}
            aria-label={t('your_account')}
            aria-current={page === 'account' ? 'page' : undefined}
            title={t('your_account')}
          >
            <Face who={team.who(me.id)} size={26} />
          </Link>
        </div>
      </header>
      <div className={`frame ${list ? 'onlist' : ''} ${folded ? 'folded' : ''}`}>
        <SeenAsBar />
        <CallBar />
        <div className="inside">
          {second && <SecondBar place={second} />}
          <main id="main" tabIndex={-1}>
            <Outlet />
          </main>
        </div>
      </div>
      <Dock />
      {finding && <Search onClose={() => find(false)} />}
    </div>
  );
}
