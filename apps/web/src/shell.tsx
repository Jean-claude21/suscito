import { Icon, IconButton } from '@kete/ui';
import { Link, Outlet } from '@tanstack/react-router';
import { type ReactNode, useEffect, useState } from 'react';
import { call, useCompany } from './shared/api.ts';
import { setAlone, useAlone } from './shared/alone.ts';
import { iconOf, type OpenApp, useAppHere, useOnlyApp } from './shared/apps.ts';
import { currentLocale, setLocale, t } from './i18n/index.ts';
import { AskPanel } from './features/asking/index.ts';
import { SeenAsBar } from './features/rights/index.ts';
import { CallBar } from './features/calls/index.ts';
import {
  Dock,
  FirstBar,
  type Place,
  SecondBar,
  useHere,
  useRemember,
} from './features/menu/index.ts';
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
  const { id: company, me } = useCompany();
  const team = useTeam();
  const alone = useAlone(company);
  const { app } = useAppHere();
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
  const placed = place && place !== 'today' ? place : undefined;
  // The list of the applications is a page: only one of them has a bar.
  const second = alone
    ? app
      ? 'apps'
      : undefined
    : placed === 'apps' && !app
      ? undefined
      : placed;
  const account = (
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
  );
  return (
    <div className={`app ${alone ? 'alone1' : ''}`}>
      <a className="skip" href="#main">
        {t('skip_to_content')}
      </a>
      {alone ? (
        <AloneTop app={app}>{account}</AloneTop>
      ) : (
        <>
          <FirstBar />
          <header id="top">
            <PhoneBack place={second} list={list} />
            <IconButton
              icon="panel"
              name={t(folded ? 'show_bar' : 'hide_bar')}
              className="fold"
              aria-expanded={!folded}
              aria-controls={second && !folded ? 'second' : undefined}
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
              {account}
            </div>
          </header>
        </>
      )}
      <div className={`frame ${list ? 'onlist' : ''} ${folded && !alone ? 'folded' : ''}`}>
        <SeenAsBar />
        <CallBar />
        <div className="inside">
          {second && <SecondBar place={second} />}
          <main id="main" tabIndex={-1}>
            <Outlet />
          </main>
          <AskPanel />
        </div>
      </div>
      {!alone && <Dock />}
      {finding && <Search onClose={() => find(false)} />}
    </div>
  );
}

/** On a phone: back to the list one came from, or the company. */
function PhoneBack({ place, list }: { place: Place | undefined; list: boolean }) {
  const { id: company, name } = useCompany();
  const { app, setting } = useAppHere();
  const only = useOnlyApp();
  const inApp = place === 'apps' ? app : undefined;
  const back =
    inApp && setting
      ? { to: `/c/${company}/apps/${inApp.id}`, name: inApp.name }
      : place && place !== 'today' && !list && !(inApp && only)
        ? { to: `/c/${company}/${place}`, name: t(NAMES[place]) }
        : undefined;
  return back ? (
    <Link className="brand mob" to={back.to as '/'}>
      <Icon name="left" />
      <b>{back.name}</b>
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
  );
}

/** One application and nothing around: what it is called, whose it is, and the way back. */
function AloneTop({ app, children }: { app: OpenApp | undefined; children: ReactNode }) {
  const { id: company, name } = useCompany();
  const called = app?.name;
  useEffect(() => {
    if (!called) return;
    const was = document.title;
    document.title = called;
    return () => void (document.title = was);
  }, [called]);
  return (
    <header id="top">
      <Link
        className="brand"
        to={app ? '/c/$company/apps/$app' : '/c/$company/apps'}
        params={{ company, app: app?.id ?? '' }}
      >
        <span className="bdg">
          <Icon name={app ? iconOf(app) : 'box'} size={17} />
        </span>
        <b>{called ?? t('nav_apps')}</b>
        <i>{name}</i>
      </Link>
      <div className="tr">
        <LocaleSwitch saved />
        <ThemeSwitch />
        <button
          type="button"
          className="btn gh"
          aria-label={t('open_in_suscito')}
          onClick={() => setAlone(null)}
        >
          <Icon name="out" size={15} />
          <span>{t('open_in_suscito')}</span>
        </button>
        {children}
      </div>
    </header>
  );
}
