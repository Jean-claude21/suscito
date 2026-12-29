import type { PinKind } from '../../shared/apps.ts';
import { t } from '../../i18n/index.ts';
import { InAdministration } from './in-administration.tsx';
import { AppBar, PinnedHere } from './in-apps.tsx';
import { InCompany } from './in-company.tsx';
import { InTalks } from './in-talks.tsx';
import type { WithBar } from './places.ts';

const INSIDE = {
  talks: ['nav_talks', InTalks],
  company: ['nav_company', InCompany],
  administration: ['nav_administration', InAdministration],
} as const;
const PINNED: Partial<Record<WithBar, PinKind[]>> = {
  talks: ['talk', 'agent', 'person', 'team'],
  company: ['project'],
};

/** What there is in the place one is in. */
export function SecondBar({ place }: { place: WithBar }) {
  if (place === 'apps') return <AppBar />;
  const [title, Inside] = INSIDE[place];
  return (
    <nav id="second" aria-label={t(title)}>
      <h2>{t(title)}</h2>
      <PinnedHere kinds={PINNED[place]} />
      <Inside />
    </nav>
  );
}
