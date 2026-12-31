import { FileRow, Icon } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { cardOf, type RunJ, type Story, useCompany } from '../../shared/api.ts';
import { fullDate, has, t, when } from '../../i18n/index.ts';
import { actionName, Face, useTeam } from '../../shared/team.tsx';
import { nodesOf, trail, useWakes } from '../attributions/index.ts';
import { ValueList } from '../base/index.ts';
import { comesBack, Return } from './return.tsx';
import { Would } from './tried.tsx';

type Step = { at: string } & (
  { kind: 'fact'; fact: Story['facts'][number] } | { kind: 'run'; run: RunJ }
);

/** What entered, who was woken by it, what they did and gave. In order, nothing hidden. */
export function Steps({ story }: { story: Story }) {
  const team = useTeam();
  const noted = new Set(
    story.tried.flatMap((one) => (one.kind === 'action' ? [`${one.body.name}_done`] : [])),
  );
  const steps: Step[] = [
    // A fact given by a run is shown with it.
    // In a trial, what an action would have done is told by the run that asked for it.
    ...story.facts
      .filter((f) => !f.run && !noted.has(f.name))
      .map((fact): Step => ({ kind: 'fact', at: fact.at, fact })),
    ...story.runs.map((run): Step => ({ kind: 'run', at: run.created, run })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const wakesOf = useWakes(team.factName);
  const met = new Set(story.runs.map((r) => r.attribution));
  const list = team.work!.attributions.filter((a) => a.enabled);
  const tries = team.work!.attributions.find((a) => a.id === story.case.tries);
  const first = tries ? tries.definition.result.fact : story.facts[0]?.name;
  const next =
    story.case.state === 'open' && story.ownPlan
      ? trail(nodesOf(list), first ?? 'message').filter((s) => !met.has(s.id))
      : [];
  if (!steps.length) return <p className="tx">{t('nothing_yet')}</p>;
  return (
    <ol className="kl">
      {steps.map((s) =>
        s.kind === 'fact' ? (
          <FactStep key={s.fact.id} fact={s.fact} story={story} />
        ) : (
          <RunStep key={s.run.id} run={s.run} story={story} />
        ),
      )}
      {next.map(({ id }) => {
        const a = list.find((x) => x.id === id)!;
        return (
          <li key={id} className="k-next">
            <span className="kd" />
            <div>
              <div className="kh">
                <Face who={team.holding(a.definition.holder.id)} size={24} />
                <span>
                  <b>{a.definition.name}</b>
                  <i>
                    {t('waits_fact', {
                      list: wakesOf(a.definition.wake).join(', '),
                    })}
                  </i>
                </span>
                <em className="s-next">{t('to_come')}</em>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function FactStep({ fact, story }: { fact: Story['facts'][number]; story: Story }) {
  const { path } = useCompany();
  const { factName, work } = useTeam();
  const action = work!.actions.find((a) => `${a.name}_done` === fact.name);
  const v = fact.values as Record<string, string>;
  const { files: brought = [], files_left_out: left = [] } = fact.values as Record<
    string,
    string[]
  >;
  const files = story.files.filter((f) => brought.includes(f.id));
  return (
    <li className="k-in">
      <span className="kd">
        <Icon
          name={
            ({ message: 'mail', record_moved: 'table', hour_came: 'clock' } as const)[
              fact.name as 'message'
            ] ?? 'check'
          }
          size={13}
        />
      </span>
      <div>
        <div className="kh">
          <span>
            <b>{factName(fact.name)}</b>
            {fact.name === 'message' && <i>{v.from}</i>}
            {fact.name === 'use_tool_done' && <i>{actionName(fact.name, fact.values)}</i>}
            {fact.name === 'record_moved' && <Moved values={fact.values} />}
          </span>
          <time dateTime={fact.at} title={fullDate(fact.at)}>
            {when(fact.at)}
          </time>
        </div>
        {fact.name === 'message' ? (
          <details open={(v.text?.length ?? 0) < 600}>
            <summary>{v.subject || t('see_message')}</summary>
            <p className="asis">{v.text}</p>
          </details>
        ) : fact.name === 'use_tool_done' ? (
          <details>
            <summary>{t('what_it_answered')}</summary>
            <p className="asis">{v.answer}</p>
          </details>
        ) : (
          action && <ValueList fields={action.fields} values={fact.values} own />
        )}
        {!!files.length && <FileRow files={files.map((f) => cardOf(path, f))} />}
        {!!left.length && <p className="warn">{t('files_left_out', { list: left.join(', ') })}</p>}
      </div>
    </li>
  );
}

/** Which record, and what of it changed. */
function Moved({ values }: { values: Record<string, unknown> }) {
  const { id: company } = useCompany();
  const { record, title, model, change, fields } = values as {
    record: string;
    title: string;
    model: string;
    change: string;
    fields: string[];
  };
  if (values.closed) return <i>{t('record_kept')}</i>;
  return (
    <i>
      <Link
        className="lnk"
        to="/c/$company/base/$model/$record"
        params={{ company, model: values.model_id as string, record }}
      >
        {title}
      </Link>{' '}
      {change === 'created'
        ? t('moved_created', { model })
        : fields.length > 0 && t('moved_changed', { model, fields: fields.join(', ') })}
    </i>
  );
}

function RunStep({ run, story }: { run: RunJ; story: Story }) {
  const { id: company, mayManage } = useCompany();
  const team = useTeam();
  const attribution = team.work!.attributions.find((a) => a.id === run.attribution);
  const given = story.facts.filter((f) => f.run === run.id);
  const acted = story.actions.filter((a) => a.run === run.id);
  const old = run.standing === 'stale' || run.state === 'dropped';
  const by = attribution?.definition.does ? 'auto' : attribution?.definition.holder.id;
  const holder = team.holding(run.agent ?? (by === 'auto' ? by : (given[0]?.actor.id ?? by)));
  const state = old ? 'old' : run.state;
  const waits = comesBack(run);
  const problem = run.problem && `problem_${run.problem}`;
  return (
    <li className={`k-${state}`}>
      <span className="kd">
        {state === 'done' ? (
          <Icon name="check" size={13} />
        ) : state === 'failed' ? (
          <Icon name="alert" size={13} />
        ) : null}
      </span>
      <div>
        <details open={!old && !['done', 'skipped'].includes(run.state)}>
          <summary className="kh">
            <Face who={holder} size={24} awake={state === 'done'} />
            <span>
              <b>{run.name || t(run.learns ? 'learns_run' : 'conversation')}</b>
              <i>
                {holder?.name ?? t('someone_gone')} ·{' '}
                {when(run.ended ?? run.started ?? run.created)}
              </i>
            </span>
            <em className={`s-${state}`}>
              {t(
                run.learns && state === 'ready'
                  ? 'to_come'
                  : waits
                    ? 'run_waits'
                    : run.standing === 'held' && !old
                      ? 'run_held'
                      : state === 'ready' && team.work?.capped.includes(run.agent ?? '')
                        ? 'run_capped'
                        : `run_${state}`,
              )}
            </em>
          </summary>
          {run.learns && <p className="tx">{t('learns_run_tip')}</p>}
          <dl className="why">
            {run.woken.length > 0 && <dt>{t('woken_by')}</dt>}
            <dd>
              {run.woken
                .map((f) =>
                  f.version > 1
                    ? t('fact_version', { name: team.factName(f.name), n: f.version })
                    : team.factName(f.name),
                )
                .join(', ')}
            </dd>
            {run.note?.answer && (
              <>
                <dt>{t('with_remark')}</dt>
                <dd className="asis">{run.note.answer}</dd>
              </>
            )}
            {run.notBefore && run.state === 'ready' && !waits && (
              <>
                <dt>{t('starts_again')}</dt>
                <dd>{fullDate(run.notBefore)}</dd>
              </>
            )}
            {run.attributionVersion && (
              <>
                <dt>{t('rule')}</dt>
                <dd>
                  {t('version_n', { n: run.attributionVersion })}
                  {mayManage && attribution && (
                    <>
                      {' '}
                      <Link
                        className="lnk"
                        to="/c/$company/diagram/$attribution"
                        params={{ company, attribution: attribution.id }}
                      >
                        {t('change_rule')}
                      </Link>
                    </>
                  )}
                </dd>
              </>
            )}
          </dl>
        </details>
        {(waits || run.state === 'waiting') && <Return run={run} talk={story.case.id} />}
        {!old && problem && run.state !== 'done' && (
          <p className="warn">{t(has(problem) ? problem : 'problem_agent_error')}</p>
        )}
        {!old &&
          given.map((f) => (
            <div key={f.id} className="gives">
              <span className="ft">{team.factName(f.name)}</span>
              {attribution && (
                <ValueList fields={attribution.definition.result.fields} values={f.values} />
              )}
            </div>
          ))}
        {story.tried
          .filter((one) => one.run === run.id)
          .map((one) => (
            <Would key={one.id} one={one} />
          ))}
        {acted.map((a) => (
          <p key={a.id} className={`act a-${a.state}`}>
            <Icon
              name={
                a.state === 'done'
                  ? 'check'
                  : ['failed', 'unsure'].includes(a.state)
                    ? 'alert'
                    : a.state === 'refused' || a.state === 'withdrawn'
                      ? 'x'
                      : 'clock'
              }
              size={13}
            />
            {actionName(a.name, a.input)}
            {typeof a.input.to === 'string' && ` (${a.input.to})`} : {t(`action_state_${a.state}`)}
          </p>
        ))}
      </div>
    </li>
  );
}
