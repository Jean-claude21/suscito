import { Composer } from '@kete/chat';
import { Button, Icon, Loading } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import {
  call,
  type CaseJ,
  useCases,
  useCompany,
  useDo,
  useRecent,
  useRequests,
  useSend,
  ready,
} from '../../shared/api.ts';
import { BackCard, ForWhom } from '../absences/index.ts';
import { doubts, nodesOf } from '../attributions/index.ts';
import { useOpenApps } from '../../shared/apps.ts';
import { fullDate, t, when } from '../../i18n/index.ts';
import { Beginning, useBegun } from '../company-models/index.ts';
import { CapNotice } from '../caps/index.ts';
import { LatestBriefings } from '../briefings/index.ts';
import { TodayGoals, useBetsWaiting, useGoals, waiting, WhatFor } from '../goals/index.ts';
import { InviteDevice } from '../notices/index.ts';
import { RequestCard } from '../requests/index.ts';
import { kept } from '../talks/index.ts';
import { Face, moodText, useTeam } from '../../shared/team.tsx';
import { NewMessage } from '../cases/index.ts';

export function Today() {
  const { id: company, me, mayWork } = useCompany();
  const team = useTeam();
  const { data: requests } = useRequests();
  const { data: recent } = useRecent();
  const goals = waiting(useGoals().data?.goals ?? []);
  const bets = useBetsWaiting().length;
  const [opened, setOpened] = useState<string | null>(null);
  if (!team.loaded || !requests) return <Loading />;

  const mine = requests.filter((r) => r.person === me.id);
  const asked = mine.length + goals.filter((w) => w.why === 'said').length + bets;
  const others = requests.filter((r) => r.person !== me.id);
  // The first on the page: those one stands in for come before.
  const open = opened ?? (mine.find((r) => r.standsFor) ?? mine[0])?.id;
  const nodes = nodesOf(team.work!.attributions.filter((a) => a.enabled));
  const found = doubts(nodes, team.outsideFacts);
  const evening = new Date().getHours() >= 18;
  return (
    <div className="sc">
      <div className="col">
        <h1 className="hi">
          {t(evening ? 'good_evening' : 'hello', { name: me.name.split(' ')[0]! })}
        </h1>
        <p className="sub">
          {asked
            ? t('decisions_wait', { n: asked })
            : goals.length
              ? t('goals_to_look', { n: goals.length })
              : t('nothing_waits')}
        </p>
        <BackCard />
        <MachineNotice />
        <CapNotice />
        <Beginning />
        <FirstSteps />
        {/* Before anything happened there is nothing to be told. */}
        {!!recent?.length && <InviteDevice />}
        <LatestBriefings invite={!!recent?.length} />
        {mayWork && team.agents.length > 0 && <Ask />}
        {team.agents.length > 0 && (
          <div className="crew">
            {team.agents.map((w) => (
              <Link key={w.id} to="/c/$company/agents/$agent" params={{ company, agent: w.id }}>
                <Face who={w} size={56} />
                <b>{w.name}</b>
                <i className={`m-${w.mood}`}>{moodText(w)}</i>
              </Link>
            ))}
          </div>
        )}
        <ForWhom asks={mine}>
          {(these) => (
            <div className="dl">
              {these.map((r) => (
                <RequestCard
                  key={r.id}
                  ask={r}
                  open={r.id === open}
                  onToggle={() => setOpened(r.id === open ? '' : r.id)}
                />
              ))}
            </div>
          )}
        </ForWhom>
        <TodayGoals />
        <WhatFor />
        {others.length > 0 && (
          <>
            <h2>{t('waits_for_others')}</h2>
            <div className="dl">
              {others.map((r) => (
                <RequestCard
                  key={r.id}
                  ask={r}
                  open={r.id === opened}
                  onToggle={() => setOpened(r.id === opened ? '' : r.id)}
                />
              ))}
            </div>
          </>
        )}
        {found.length > 0 && (
          <>
            <h2>{t('second_look')}</h2>
            <ul className="ck">
              {found.map((d) => {
                const name = team.work!.attributions.find((a) => a.id === d.id)!.definition.name;
                return (
                  <li key={d.id + d.kind}>
                    <span className="ci">
                      <Icon name="alert" size={15} />
                    </span>
                    <span>
                      <b>
                        {d.kind === 'dead'
                          ? t('doubt_dead', { name, fact: team.factName(d.fact!) })
                          : t('doubt_loop', { name })}
                      </b>
                      <i>{t(d.kind === 'dead' ? 'doubt_dead_tip' : 'doubt_loop_tip')}</i>
                    </span>
                    <Link
                      className="btn"
                      to="/c/$company/diagram/$attribution"
                      params={{ company, attribution: d.id }}
                    >
                      {t('open')}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {!!recent?.length && (
          <>
            <h2>{t('what_happened')}</h2>
            <Bus list={recent.slice(0, 8)} />
          </>
        )}
      </div>
    </div>
  );
}

/** What went by lately, each with its case. */
export function Bus({ list }: { list: NonNullable<ReturnType<typeof useRecent>['data']> }) {
  const { id: company } = useCompany();
  const team = useTeam();
  return (
    <ul className="bus">
      {list.map((f) => (
        <li key={f.id}>
          <time dateTime={f.at} title={fullDate(f.at)}>
            {when(f.at)}
          </time>
          {f.actor.kind === 'system' ? (
            <span className="xt">
              <Icon name={f.name === 'message' ? 'mail' : 'check'} size={13} />
            </span>
          ) : (
            <Face who={team.who(f.actor.id)} size={20} awake />
          )}
          <span>
            <Link className="lnk" to="/c/$company/cases/$case" params={{ company, case: f.case }}>
              {f.caseTitle}
            </Link>
            <i className="ft">{team.factName(f.name)}</i>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Writes to an agent from here; the conversation opens. */
function Ask() {
  const { id: company } = useCompany();
  const { agents } = useTeam();
  const [chosen, choose] = useState(agents[0]!.id);
  const go = useNavigate();
  const send = useSend();
  const open = useDo<{ text: string; files: string[] }, CaseJ>((path, said) =>
    call('POST', `${path}/talks`, { with: [{ kind: 'agent', id: chosen }], ...said }),
  );
  return (
    <Composer
      {...kept(`ask:${company}`)}
      upload={send}
      placeholder={t('what_needs_doing')}
      busy={open.isPending}
      onSend={(said) =>
        open
          .mutateAsync(said)
          .then((talk) => go({ to: '/c/$company/talks/$talk', params: { company, talk: talk.id } }))
      }
    >
      {agents.length > 1 && (
        <label className="to">
          <span>{t('to_whom')}</span>
          <select value={chosen} onChange={(e) => choose(e.target.value)}>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </Composer>
  );
}

/** Agents think on their owner's machine: when it is away, their work waits, and the owner is told. */
export function MachineNotice() {
  const { id: company, me, mayManage } = useCompany();
  const { agents, work } = useTeam();
  const cases = useCases('case');
  const mine = agents.filter((a) => a.agent.owner === me.id);
  if (!mine.length || !work?.attributions.length) return null;
  const m = me.machines.find((one) => one.state === 'signed_out') ?? me.machines[0];
  if (me.machines.some((one) => ready(one) || one.state === 'preparing')) return null;
  // The first steps already ask for it, just below.
  if (!m && mayManage && cases.data && !cases.data.pages[0]!.length) return null;
  return (
    <section className="gu" role="status">
      <Icon name="alert" size={18} />
      <span>
        <b>
          {t(
            !m ? 'machine_none' : m.state === 'signed_out' ? 'machine_signed_out' : 'machine_away',
          )}
        </b>
        <p>
          {t(
            !m
              ? 'machine_none_tip'
              : m.state === 'signed_out'
                ? 'machine_signed_out_tip'
                : 'machine_away_tip',
          )}
        </p>
      </span>
      <Link
        className="btn"
        to="/c/$company/connections"
        params={{ company }}
        search={m ? {} : { add: 'computer' }}
      >
        {t(m ? 'see' : 'connect_it')}
      </Link>
    </section>
  );
}

/** From nothing to a first loop that turns. Gone once it has. */
function FirstSteps() {
  const { id: company, me, mayManage } = useCompany();
  const team = useTeam();
  const cases = useCases('case');
  const [writing, write] = useState(false);
  const begun = useBegun();
  const apps = useOpenApps();
  const install = useDo<void>((path) => call('POST', `${path}/starter`), {
    then: ['work', 'models'],
  });
  if (!cases.data || !mayManage || !apps) return null;
  const designed = team.work!.attributions.length > 0;
  // Begun from a model, or with nothing at all: something else says where to go.
  if (begun !== false || (!designed && !apps.length)) return null;
  const steps = [
    {
      done: designed,
      title: t('step_design'),
      text: t('step_design_tip'),
      action: (
        <>
          <Button kind="pri" busy={install.isPending} onClick={() => install.mutate()}>
            {t('install_starter')}
          </Button>
          <Link className="btn" to="/c/$company/agents/$agent" params={{ company, agent: 'new' }}>
            {t('start_alone')}
          </Link>
        </>
      ),
    },
    {
      done: me.machines.some(ready),
      title: t('step_machine'),
      text: t('step_machine_tip'),
      action: (
        <Link className="btn pri" to="/c/$company/connections" params={{ company }}>
          {t('connect_it')}
        </Link>
      ),
    },
    {
      done: cases.data.pages[0]!.length > 0,
      title: t('step_message'),
      text: t('step_message_tip'),
      action: (
        <Button kind="pri" onClick={() => write(true)}>
          {t('paste_message')}
        </Button>
      ),
    },
  ];
  if (steps.every((s) => s.done) || (steps[0]!.done && steps[2]!.done)) return null;
  const now = steps.findIndex((s) => !s.done);
  return (
    <>
      <h2>{t('first_steps')}</h2>
      <ol className="steps">
        {steps.map((s, i) => (
          <li key={i} className={s.done ? 'done' : i === now ? 'now' : ''}>
            <span className="kd">{s.done ? <Icon name="check" size={13} /> : i + 1}</span>
            <div>
              <b>{s.title}</b>
              {s.done ? <span className="sr">{t('done')}</span> : <p>{s.text}</p>}
              {!s.done && (i === now || (i === 2 && designed)) && (
                <div className="row">{s.action}</div>
              )}
            </div>
          </li>
        ))}
      </ol>
      {writing && <NewMessage onClose={() => write(false)} />}
    </>
  );
}
