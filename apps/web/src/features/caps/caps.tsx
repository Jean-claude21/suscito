// How many works a month: for all the agents together, and for each. Nothing written, nothing held.
import { Button, FormError, Loading, longDay, Problem, tell } from '@kete/ui';
import { type FormEvent, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { AgentFace } from '../../shared/face.tsx';
import { useTeam } from '../../shared/team.tsx';
import { short } from '../review/index.ts';
import { type CapJ, type CapsJ, useCaps, useSaveCaps, zone } from './api.ts';
import './caps.css';

export function Caps() {
  const { data, error, refetch } = useCaps();
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!data) return <Loading />;
  return <Form now={data} />;
}

const keyOf = ({ agent }: CapJ) => agent ?? 'all';

function Form({ now }: { now: CapsJ }) {
  const { who } = useTeam();
  const save = useSaveCaps();
  /** Only what was touched: the rest follows what others set meanwhile. */
  const [typed, type] = useState<Record<string, string>>({});
  const shown = (cap: CapJ) => typed[keyOf(cap)] ?? `${cap.works ?? ''}`;
  const moved = now.caps.filter((cap) => shown(cap) !== `${cap.works ?? ''}`);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      {
        zone,
        caps: moved.map((cap) => ({
          agent: cap.agent,
          works: shown(cap) === '' ? null : Number(shown(cap)),
        })),
      },
      {
        onSuccess: () => {
          // What was typed meanwhile stays.
          type((all) =>
            Object.fromEntries(Object.entries(all).filter(([key, value]) => typed[key] !== value)),
          );
          tell(t('saved'));
        },
      },
    );
  };
  return (
    <form className="caps" onSubmit={submit}>
      <p className="tx">{t('caps_tip', { day: longDay(now.until) })}</p>
      <ul>
        {now.caps.map((cap) => {
          const agent = cap.agent ? who(cap.agent) : undefined;
          const name = cap.agent ? (agent?.name ?? t('someone_gone')) : t('caps_all');
          const full = cap.works !== null && cap.used >= cap.works;
          return (
            <li key={keyOf(cap)} className={cap.agent ? '' : 'all'}>
              {agent?.kind === 'agent' && <AgentFace look={agent.look} size={26} mood="sleep" />}
              <span>
                <b>{name}</b>
                <i className={full ? 'full' : ''}>
                  {full ? `${t('caps_full')} ` : ''}
                  {cap.works === null
                    ? t('caps_used', { n: cap.used })
                    : t('caps_used_of', { n: cap.used, of: cap.works })}
                  {cap.counted > 0 && ` · ${t('caps_tokens', { n: short(cap.tokens) })}`}
                </i>
                {cap.works !== null && (
                  <span className={`bar ${full ? 'full' : ''}`} aria-hidden>
                    <span
                      style={{
                        width: `${Math.min(100, cap.works ? (cap.used / cap.works) * 100 : 100)}%`,
                      }}
                    />
                  </span>
                )}
              </span>
              <input
                className="inp num"
                type="number"
                inputMode="numeric"
                min={0}
                max={1_000_000}
                step={1}
                aria-label={t('caps_of', { name })}
                placeholder={t('caps_none')}
                value={shown(cap)}
                onChange={(e) => type({ ...typed, [keyOf(cap)]: e.target.value })}
              />
            </li>
          );
        })}
      </ul>
      <FormError error={save.error} />
      <div>
        <Button type="submit" kind="pri" busy={save.isPending} disabled={!moved.length}>
          {t('save')}
        </Button>
      </div>
    </form>
  );
}
