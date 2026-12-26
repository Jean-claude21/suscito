import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useMe } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Mark } from '../../shared/mark.tsx';
import { LocaleSwitch, ThemeSwitch } from '../../shell.tsx';

export const LEGAL = ['notice', 'terms', 'privacy', 'cookies', 'processing'] as const;
export type LegalPage = (typeof LEGAL)[number];

export const LegalLinks = () => (
  <nav className="lgl" aria-label={t('legal')}>
    {LEGAL.map((page) => (
      <Link key={page} to="/legal/$page" params={{ page }}>
        {t(`legal_${page}`)}
      </Link>
    ))}
    <a href="mailto:contact@kete.digital">contact@kete.digital</a>
  </nav>
);

/** Every public page: the mark that leads home, the language, and the legal pages at the foot. */
export function PublicFrame({ children, wide }: { children: ReactNode; wide?: boolean }) {
  const { data: me } = useMe();
  const home = me?.companies[0];
  return (
    <div className="pub">
      <header className="pubh">
        {home ? (
          <Link
            className="brand"
            to="/c/$company/today"
            params={{ company: home.id }}
            aria-label={t('home')}
          >
            <Mark />
            <b>Suscito</b>
          </Link>
        ) : (
          <Link className="brand" to="/" aria-label={t('home')}>
            <Mark />
            <b>Suscito</b>
          </Link>
        )}
        <div className="tr">
          <LocaleSwitch />
          <ThemeSwitch />
          {me ? (
            <Link className="btn" to="/start">
              {t('open_suscito')}
            </Link>
          ) : (
            <Link className="btn" to="/sign-in">
              {t('sign_in')}
            </Link>
          )}
        </div>
      </header>
      <main className={wide ? 'wide' : 'narrow'}>{children}</main>
      <footer className="pubf">
        <LegalLinks />
      </footer>
    </div>
  );
}
