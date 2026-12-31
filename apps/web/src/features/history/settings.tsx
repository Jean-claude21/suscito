import type { Json } from '../../shared/api.ts';
import { has, ofName, t, type Key } from '../../i18n/index.ts';
import { dayOf } from '../absences/index.ts';
import type { Setting } from '../../../../server/src/features/history/index.ts';

type Named = { kind: string; name: string } | null | undefined;
const said = (key: string, params: Record<string, string | number>) =>
  t((has(key) ? key : 'set_other') as Key, params);

/** A setting that was changed, in words: the names are those of that day. */
export function settingText({ actor, on, what, did, name, detail }: Json<Setting>): string {
  const d = detail as Record<string, unknown>;
  const to = d.everyone ? t('set_everyone') : ((d.to as Named)?.name ?? '');
  const page =
    d.page === 'cases'
      ? t('nav_cases')
      : d.page === '*'
        ? t('other_pages')
        : ((d.page as Named)?.name ?? '');
  const params = {
    name,
    of: ofName(name),
    to,
    page,
    level:
      typeof d.level === 'string' && has(`access_${d.level}`) ? t(`access_${d.level}` as Key) : '',
    role: typeof d.role === 'string' && has(`role_${d.role}`) ? t(`role_${d.role}` as Key) : '',
    until: typeof d.until === 'string' ? dayOf(d.until) : '',
    n: Number(d.n ?? 0),
  };
  if (what === 'absence') {
    // Whoever hands over their own is not named twice.
    const of = actor.kind === 'person' && actor.id === on ? 'away' : 'absence';
    return said(`set_${of}_${did === 'set' && d.until ? 'until' : did}`, params);
  }
  if (what === 'agent' && did === 'taken_back')
    return `${said('set_agent_taken_back', params)}${d.asks ? `, ${t('set_asks_now')}` : ''}`;
  if (what === 'service' && did === 'changed' && to) return said('set_service_for', params);
  return said(`set_${what}_${did}`, params);
}
