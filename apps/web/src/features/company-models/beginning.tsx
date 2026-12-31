// The first days of a company: where to begin when there is nothing, then a few things to do.
import { Button, Dialog, FormError, Icon, IconButton, Loading, tell } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { call, ready, useCompany, useDo } from '../../shared/api.ts';
import { useModelAddress, useOpenApps } from '../../shared/apps.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { type StartJ, useExample, useStart } from './data.ts';

/** Undefined until it is known: whether this company began from a model. */
export const useBegun = () => {
  const { mayManage } = useCompany();
  const { data } = useStart(mayManage);
  return mayManage ? data?.begun : false;
};

export function Beginning() {
  const { mayManage } = useCompany();
  const { data: start } = useStart(mayManage);
  const { work } = useTeam();
  const apps = useOpenApps();
  if (!mayManage || !start || !apps || !work) return null;
  if (!start.begun && !apps.length && !work.attributions.length) return <Nothing />;
  return (
    <>
      {start.first.length > 0 && <First start={start} />}
      {start.sample > 0 && <ExampleHere n={start.sample} />}
    </>
  );
}

function Nothing() {
  const { id: company } = useCompany();
  const loop = useDo<void>((path) => call('POST', `${path}/starter`), {
    then: ['work', 'models', 'menu', 'views', 'boards', 'rights'],
  });
  return (
    <section className="blank1">
      <h2>{t('company_empty')}</h2>
      <p className="tx">{t('company_empty_tip')}</p>
      <div className="row">
        <Link className="btn pri" to="/c/$company/models" params={{ company }}>
          {t('from_model')}
        </Link>
        <Link className="btn" to="/c/$company/apps/new" params={{ company }}>
          {t('one_app_only')}
        </Link>
      </div>
      <HowItWorks />
      <p className="tx">
        {t('or_first_loop')}{' '}
        <button
          type="button"
          className="lnk"
          disabled={loop.isPending}
          onClick={() => loop.mutate()}
        >
          {t('install_starter')}
        </button>
      </p>
    </section>
  );
}

const HowItWorks = () => (
  <p className="tx">
    <Link className="lnk" to="/c/$company/how" params={{ company: useCompany().id }}>
      {t('how_suscito')}
    </Link>
  </p>
);

type Going = StartJ['first'][number];

function First({ start }: { start: StartJ }) {
  const { me } = useCompany();
  const see = useDo<string>((path, key) => call('POST', `${path}/start/seen`, { key }), {
    then: ['start'],
    quiet: true,
    soon: true,
  });
  const close = useDo<void>((path) => call('DELETE', `${path}/start`), { then: ['start'] });
  const done = (f: Going) => (f.to.do === 'machine' ? me.machines.some(ready) : f.done);
  const n = start.first.filter(done).length;
  return (
    <section className="first5" aria-labelledby="first5">
      <header>
        <h2 id="first5">{t('to_begin')}</h2>
        <span className="tx">{t('n_of', { n, all: start.first.length })}</span>
        <IconButton icon="x" name={t('begin_hide')} small onClick={() => close.mutate()} />
      </header>
      <ul>
        {start.first.map((f) => (
          <li key={f.key} className={done(f) ? 'done' : ''}>
            <Way to={f.to} onOpen={() => !f.done && see.mutate(f.key)}>
              <span className="tick">{done(f) && <Icon name="check" size={14} />}</span>
              <span>
                <b>{f.title}</b>
                <i>{f.say}</i>
              </span>
              {done(f) && <span className="sr">{t('done')}</span>}
              <Icon name="right" size={14} />
            </Way>
          </li>
        ))}
      </ul>
      <HowItWorks />
    </section>
  );
}

/** Each leads to the real page where it is done. */
function Way({ to, onOpen, children }: { to: Going['to']; onOpen(): void; children: ReactNode }) {
  const { id: company } = useCompany();
  const addressOf = useModelAddress();
  const apps = useOpenApps() ?? [];
  const app = to.app ?? '';
  const form = apps.find((a) => a.id === app)?.pages.find((p) => p.aim === 'form');
  const table = to.model ? addressOf?.(to.model) : undefined;
  const at = `/c/${company}`;
  const [path, search] = {
    record: [table ? `${at}/apps/${table.params.app}/${table.params.page}` : `${at}/apps`, {}],
    paper: [`${at}/setup/${app}/documents`, { table: to.model }],
    form: [form ? `${at}/apps/${app}/${form.id}` : `${at}/apps/${app}`, {}],
    steps: [`${at}/setup/${app}/steps`, {}],
    access: [`${at}/setup/${app}/access`, {}],
    agent: [`${at}/agents/${to.agent}`, { show: 'sheet' }],
    skill: [`${at}/agents/${to.agent}`, { show: 'sheet', skill: to.skill }],
    mail: [`${at}/connections/mail/new`, {}],
    machine: [`${at}/connections`, { add: 'computer' }],
    goals: [`${at}/objectives`, {}],
  }[to.do as 'record']! as [string, object];
  return (
    <Link to={path as '/'} search={search as never} onClick={onOpen}>
      {children}
    </Link>
  );
}

function ExampleHere({ n }: { n: number }) {
  const [asking, ask] = useState(false);
  return (
    <div className="todo1 ex2">
      <Icon name="eye" />
      <span>
        <b>{t('example_here')}</b>
        <i>{t('example_here_tip', { n })}</i>
      </span>
      <Button onClick={() => ask(true)}>{t('remove_example')}</Button>
      {asking && <Leaving onClose={() => ask(false)} />}
    </div>
  );
}

/** What goes with the example, read before it does. */
function Leaving({ onClose }: { onClose(): void }) {
  const { data } = useExample();
  const touched = { then: ['start', 'records', 'record', 'changes', 'goals', 'history'] };
  const undo = useDo<string>(
    (path, change) => call('POST', `${path}/changes/${change}/undo`),
    touched,
  );
  // Said by the job itself: once the example is gone, what asked for it is no longer there.
  const remove = useDo<void>(
    async (path) => {
      const { change } = await call<{ change: string }>('DELETE', `${path}/start/example`);
      tell(t('example_gone'), () => undo.mutate(change));
    },
    { ...touched, quiet: true },
  );
  const since = data?.filter((r) => !r.made_up) ?? [];
  const list = (title: string, all: NonNullable<typeof data>) =>
    all.length > 0 && (
      <>
        <h3>{title}</h3>
        <ul className="gone2">
          {all.map((r) => (
            <li key={r.id}>
              <b>{r.title}</b> <i>{r.model}</i>
            </li>
          ))}
        </ul>
      </>
    );
  return (
    <Dialog title={t('remove_example')} onClose={onClose}>
      {data ? (
        <>
          <p>{t('remove_example_tip')}</p>
          {list(
            t('example_records'),
            data.filter((r) => r.made_up),
          )}
          {list(t('born_of_example'), since)}
          <FormError error={remove.error} />
          <div className="row">
            <Button kind="pri" busy={remove.isPending} onClick={() => remove.mutate()}>
              {t('remove_n_records', { n: data.length })}
            </Button>
            <Button onClick={onClose}>{t('cancel')}</Button>
          </div>
        </>
      ) : (
        <Loading />
      )}
    </Dialog>
  );
}
