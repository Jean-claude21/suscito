import { Button, Icon } from '@kete/ui';
import type { Values } from '@kete/base';
import { Link, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { call, type Story, useCompany, useDo } from '../../shared/api.ts';
import { fullDate, t } from '../../i18n/index.ts';
import { actionName, useTeam } from '../../shared/team.tsx';
import { TriedRecords, ValueList } from '../base/index.ts';
import { Effects } from '../requests/index.ts';

type Tried = Story['tried'][number];

/** The records that exist only here are named as this trial wrote them. */
export function Within({ story, children }: { story: Story; children: ReactNode }) {
  const names = new Map(
    story.tried.flatMap((one) =>
      one.kind === 'change'
        ? one.body.effects.flatMap((e): [string, string][] =>
            e.on === 'record' && !e.before && e.after
              ? [[e.id, String(e.after.values.title ?? '')]]
              : [],
          )
        : [],
    ),
  );
  return <TriedRecords.Provider value={names}>{children}</TriedRecords.Provider>;
}

/** What would have been written, sent or waited for. */
export function Would({ one }: { one: Tried }) {
  const { work } = useTeam();
  const kind = one.kind === 'action' && work!.actions.find((a) => a.name === one.body.name);
  const tool = one.kind === 'action' && one.body.name === 'use_tool';
  return (
    <div className="gives wld">
      <p>
        <Icon
          name={one.kind === 'change' ? 'table' : one.kind === 'later' ? 'clock' : 'send'}
          size={14}
        />
        <b>
          {one.kind === 'change'
            ? t('would_write')
            : one.kind === 'later'
              ? t('would_come_back', { at: fullDate(one.body.at) })
              : t('would_do', { what: actionName(one.body.name, one.body.input) })}
        </b>
        {one.asks && <span className="ft">{t('would_ask')}</span>}
      </p>
      {one.kind === 'change' ? (
        <Effects effects={one.body.effects} />
      ) : one.kind === 'later' ? (
        <p className="tx">{one.body.why}</p>
      ) : tool ? (
        <pre>{pretty(one.body.input)}</pre>
      ) : (
        kind && <ValueList fields={kind.fields} values={one.body.input} own />
      )}
    </div>
  );
}
function pretty({ input }: Values): string {
  try {
    return JSON.stringify(JSON.parse(input as string), null, 2);
  } catch {
    return String(input);
  }
}

/** The way back: to the rule that is tried. */
export function ToRule({ of }: { of: string }) {
  const { id: company } = useCompany();
  return (
    <Link
      className="ib"
      to="/c/$company/diagram/$attribution"
      params={{ company, attribution: of }}
      aria-label={t('back_rule')}
      title={t('back_rule')}
    >
      <Icon name="left" />
    </Link>
  );
}

/** Says that nothing is for real, and tries again once the rule is changed. */
export function TrialNote({ story, working }: { story: Story; working: boolean }) {
  const { id: company, mayManage } = useCompany();
  const { work } = useTeam();
  const go = useNavigate();
  const of = work!.attributions.find((a) => a.id === story.case.tries);
  const again = useDo<void, { case: string }>(
    (path) => call('POST', `${path}/attributions/${of!.id}/trials`, { case: story.case.id }),
    { then: ['trials', 'requests'] },
  );
  const stop = useDo<void>(
    (path) => call('POST', `${path}/cases/${story.case.id}`, { state: 'closed' }),
    { then: ['case', 'trials', 'requests'] },
  );
  return (
    <div className="note trn">
      <p>
        <b>{t('is_trial')}</b> {t('is_trial_tip')}
      </p>
      {of && mayManage && (working || !story.case.triesChange) && (
        <div className="row">
          {working ? (
            <Button busy={stop.isPending} onClick={() => stop.mutate()}>
              {t('trial_stop')}
            </Button>
          ) : (
            <Button
              kind="pri"
              busy={again.isPending}
              onClick={() =>
                again.mutate(undefined, {
                  onSuccess: (made) =>
                    void go({
                      to: '/c/$company/cases/$case',
                      params: { company, case: made.case },
                    }),
                })
              }
            >
              {t('trial_again')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
