// What goes on about a record: what is asked, what is in hand, and what is to come.
import { Button, Icon, Part } from '@kete/ui';
import type { Next } from '@kete/work';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { call, type Json, useCompany, useDo, useNext, useRequests } from '../../shared/api.ts';
import { fullDate, t } from '../../i18n/index.ts';
import { AUTO, Face, useTeam } from '../../shared/team.tsx';
import { RequestCard } from '../requests/index.ts';

type NextJ = Json<Next>;

export function NextSteps({ record }: { record: string }) {
  const { me } = useCompany();
  const { data: list = [] } = useNext(record);
  const { data: requests = [] } = useRequests();
  const [opened, open] = useState<string>();
  if (!list.length) return null;
  // What waits for whoever looks is open already.
  const mine = list.find((n) => n.request && n.person === me.id)?.request;
  const at = opened ?? mine;
  return (
    <Part level="h2" title={t('and_now')} count={list.length}>
      <div className="nxt">
        {list.map((n) => {
          const ask = requests.find((r) => r.id === n.request);
          return ask ? (
            <RequestCard
              key={n.run}
              ask={ask}
              open={at === ask.id}
              onToggle={() => open(at === ask.id ? '' : ask.id)}
            />
          ) : (
            <Coming key={n.run} next={n} />
          );
        })}
      </div>
    </Part>
  );
}

/** In hand, or planned: a person need not wait, or may not want it at all. */
function Coming({ next: n }: { next: NextJ }) {
  const { id: company, mayWork } = useCompany();
  const { who, work } = useTeam();
  const decide = useDo<'now' | 'never'>(
    (path, when) => call('POST', `${path}/cases/${n.case}/returns/${n.run}`, { when }),
    { then: ['record', 'records', 'case', 'cases', 'requests'] },
  );
  const held = work?.attributions.find((a) => a.id === n.attribution)?.definition.holder;
  const holder = who(n.agent ?? n.person) ?? (held?.kind === 'auto' ? AUTO : who(held?.id));
  const waits = n.state === 'waiting';
  return (
    <div className="cmg">
      <Face who={holder} size={30} awake={!waits} />
      <span>
        <b>{n.name}</b>
        <i>
          {waits && <Icon name="clock" size={12} />}
          {waits
            ? t('planned_at', { at: fullDate(n.at!) })
            : t(n.request ? 'asked_to' : 'in_hand_of', { who: holder?.name ?? '' })}
        </i>
      </span>
      {waits && mayWork ? (
        <div className="row">
          <Button busy={decide.isPending} onClick={() => decide.mutate('now')}>
            {t('go_on_now')}
          </Button>
          <Button kind="gh" busy={decide.isPending} onClick={() => decide.mutate('never')}>
            {t('cancel')}
          </Button>
        </div>
      ) : (
        <Link className="lnk" to="/c/$company/cases/$case" params={{ company, case: n.case }}>
          {t('see_its_case')}
        </Link>
      )}
    </div>
  );
}
