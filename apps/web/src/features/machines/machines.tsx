import {
  Button,
  CopyLine,
  Dialog,
  Field,
  FormError,
  Icon,
  IconButton,
  Loading,
  Seg,
  Sure,
} from '@kete/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { call, client, type Machine, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';

/** What is known of each program. One that is not here is shown by its name. */
export const PROGRAMS: Record<string, { logo: string; name: string; byCode?: true }> = {
  antigravity: { logo: '/logos/antigravity.svg', name: 'Antigravity' },
  codex: { logo: '/logos/openai.svg', name: 'Codex', byCode: true },
};
const STEPS = {
  antigravity: { how: 'how_antigravity', signIn: ['agy acp --login'] },
  codex: { how: 'how_codex', signIn: ['codex login'] },
  both: { how: 'how_both', signIn: ['agy acp --login', 'codex login'] },
  other: { how: 'how_other', signIn: [] },
} as const;
type Choice = keyof typeof STEPS;
const NAMES = { both: 'antigravity,codex', other: 'my-agent' } as const;

const again = () => client.invalidateQueries({ queryKey: ['me'] });

/** Where the person's agents think, with their own subscriptions. */
export function Machines() {
  const { me } = useCompany();
  const { add: asked } = useSearch({ strict: false }) as { add?: 'computer' };
  const go = useNavigate();
  // Who comes from "connect my computer" finds it open, unless a place without anything to install is offered.
  const [adding, add] = useState(asked === 'computer' && !me.sandbox);
  const [signing, signIn] = useState<string | null>(null);
  const [renewing, renew] = useState<Machine | null>(null);
  const [removing, remove] = useState<Machine | null>(null);
  const done = { onSuccess: again };
  const box = useDo<void>(() => call('POST', '/v1/me/machines', { kind: 'sandbox' }));
  const retry = useDo<string>((_, id) => call('POST', `/v1/me/machines/${id}/retry`));
  const gone = useDo<string>((_, id) => call('DELETE', `/v1/me/machines/${id}`));
  const mayBox = me.sandbox && !me.machines.some((m) => m.kind === 'sandbox');
  const at = me.machines.find((m) => m.id === signing);
  return (
    <section>
      <h2>{t('where_think')}</h2>
      <p className="lead">{t(me.sandbox ? 'where_think_tip' : 'where_think_own')}</p>
      {!!me.machines.length && (
        <ul className="rl">
          {me.machines.map((m) => {
            const byCode = m.agents.find((id) => PROGRAMS[id]?.byCode);
            return (
              <li className="tl mc" key={m.id}>
                <Icon name={m.kind === 'sandbox' ? 'cloud' : 'screen'} size={20} />
                <span>
                  <b>{m.name}</b>
                  <i className={{ on: 'ok', asleep: 'ok' }[m.state as string] ?? 'warn'}>
                    {t(
                      `place_${m.state === 'signed_out' && !byCode ? 'signed_out_there' : m.state}`,
                    )}
                  </i>
                  {!!m.agents.length && (
                    <span className="pg">
                      {m.agents.map((id) => (
                        <span key={id}>
                          {PROGRAMS[id] && (
                            <img
                              src={PROGRAMS[id].logo}
                              alt=""
                              width={16}
                              height={16}
                              className="logo"
                            />
                          )}
                          {PROGRAMS[id]?.name ?? id}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
                {m.state === 'signed_out' && byCode && (
                  <Button kind="pri" onClick={() => signIn(m.id)}>
                    {t('sign_in_ai')}
                  </Button>
                )}
                {m.state === 'failed' && (
                  <Button busy={retry.isPending} onClick={() => retry.mutate(m.id, done)}>
                    {t('try_again')}
                  </Button>
                )}
                {m.kind === 'own' && m.state === 'away' && (
                  <Button onClick={() => renew(m)}>{t('new_command')}</Button>
                )}
                <IconButton
                  icon="trash"
                  name={t('remove_place', { name: m.name })}
                  onClick={() => remove(m)}
                />
              </li>
            );
          })}
        </ul>
      )}
      <div className="row more">
        {mayBox && (
          <Button
            icon="cloud"
            kind={me.machines.length ? '' : 'pri'}
            busy={box.isPending}
            onClick={() => box.mutate(undefined, done)}
          >
            {t('get_sandbox')}
          </Button>
        )}
        <Button
          icon="screen"
          kind={me.machines.length || mayBox ? '' : 'pri'}
          onClick={() => add(true)}
        >
          {t('add_machine')}
        </Button>
      </div>
      {mayBox && <p className="tx">{t('get_sandbox_tip')}</p>}
      {(adding || renewing) && (
        <Connect
          machine={renewing}
          onClose={() => {
            add(false);
            if (asked) void go({ to: '.', search: {}, replace: true });
            renew(null);
          }}
        />
      )}
      {at && (
        <SignIn
          machine={at}
          program={at.agents.find((id) => PROGRAMS[id]?.byCode)!}
          onClose={() => signIn(null)}
        />
      )}
      {removing && (
        <Sure
          title={t('remove_place', { name: removing.name })}
          text={t(removing.kind === 'sandbox' ? 'remove_sandbox_tip' : 'remove_machine_tip')}
          action={t('remove')}
          onYes={() => gone.mutate(removing.id, done)}
          onClose={() => remove(null)}
        />
      )}
    </section>
  );
}

/** One line to paste on a computer or a server. */
function Connect({ machine, onClose }: { machine: Machine | null; onClose(): void }) {
  const { me } = useCompany();
  const [name, setName] = useState(machine?.name ?? t('my_computer'));
  const [choice, choose] = useState<Choice>('antigravity');
  const make = useDo<void, { id?: string; command: string }>(
    () =>
      machine
        ? call('POST', `/v1/me/machines/${machine.id}/key`)
        : call('POST', '/v1/me/machines', { name }),
    { quiet: true },
  );
  const made = make.data;
  const now = me.machines.find((m) => m.id === (machine?.id ?? made?.id));
  const { how, signIn } = STEPS[choice];
  const programs = NAMES[choice as keyof typeof NAMES] ?? choice;
  return (
    <Dialog title={t(machine ? 'new_command' : 'add_machine')} onClose={onClose}>
      {!made ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            make.mutate(undefined, { onSuccess: () => void again() });
          }}
        >
          {machine ? (
            <p>{t('new_command_tip')}</p>
          ) : (
            <Field label={t('its_name')}>
              <input
                className="inp"
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
          )}
          <div className="how">
            <p>{t('ai_choose')}</p>
            <Seg
              name={t('ai_choose')}
              value={choice}
              onChange={choose}
              options={[
                ['antigravity', 'Antigravity'],
                ['codex', 'Codex'],
                ['both', t('ai_both')],
                ['other', t('ai_other')],
              ]}
            />
          </div>
          {choice === 'both' && <p className="tx">{t('ai_both_tip')}</p>}
          {choice === 'other' && <p className="tx">{t('ai_other_tip')}</p>}
          <FormError error={make.error} />
          <div className="row">
            <Button type="submit" kind="pri" busy={make.isPending}>
              {t('see_command')}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <ol className="num">
            <li>
              {t(how)}
              {signIn.map((line) => (
                <CopyLine key={line} name={t('command')} value={line} />
              ))}
              {choice === 'other' && (
                <>
                  <p>{t('how_other_2')}</p>
                  <CopyLine
                    name={t('command')}
                    value={'SUSCITO_COMMAND_MY_AGENT=["my-agent","acp"]'}
                  />
                </>
              )}
            </li>
            <li>
              {t('paste_command')}
              <CopyLine name={t('suscito_command')} value={`${made.command} ${programs}`} />
              <p className="warn">{t('shown_once')}</p>
            </li>
          </ol>
          <p className={now?.state === 'on' ? 'ok' : 'tx'} role="status">
            {t(
              now?.state === 'on'
                ? 'place_on'
                : now?.state === 'signed_out'
                  ? 'place_signed_out'
                  : 'waiting_machine',
            )}
          </p>
          <p className="tx">
            {t('machine_limits')} {programs.includes('antigravity') && t('limits_antigravity')}
          </p>
        </>
      )}
    </Dialog>
  );
}

interface Asked {
  program: string;
  state: 'asked' | 'code' | 'done' | 'failed';
  url?: string;
  code?: string;
}
/** The person signs in on their provider's own page. Only a link and a code come here. */
function SignIn({
  machine,
  program,
  onClose,
}: {
  machine: Machine;
  program: string;
  onClose(): void;
}) {
  const path = `/v1/me/machines/${machine.id}/sign-in`;
  const key = ['sign-in', machine.id];
  const ask = useDo<void>(() => call('POST', path, { program }), { quiet: true });
  const { mutate } = ask;
  const go = () =>
    mutate(undefined, { onSuccess: () => void client.invalidateQueries({ queryKey: key }) });
  // Asked once, when it opens.
  useEffect(go, []);
  const { data } = useQuery({
    queryKey: key,
    queryFn: () => call<Asked | null>('GET', path),
    enabled: ask.isSuccess,
  });
  const state = ask.isError ? 'failed' : ask.isSuccess ? (data?.state ?? 'asked') : 'asked';
  const name = PROGRAMS[program]?.name ?? program;
  return (
    <Dialog title={t('sign_in_to', { name })} onClose={onClose}>
      <div role="status">
        {state === 'asked' && (
          <>
            <Loading />
            <p>{t('sign_in_coming')}</p>
          </>
        )}
        {state === 'done' && <p className="ok">{t('sign_in_done')}</p>}
        {state === 'failed' && <p className="warn">{t('sign_in_failed')}</p>}
      </div>
      {state === 'code' && data?.url && (
        <>
          <ol className="num">
            <li>
              {t('sign_in_copy')}
              <CopyLine name={t('sign_in_code')} value={data.code ?? ''} />
            </li>
            <li>
              {t('sign_in_open', { host: new URL(data.url).host })}
              <p>
                <a className="btn pri" href={data.url} target="_blank" rel="noreferrer">
                  {t('open_page')}
                </a>
              </p>
            </li>
          </ol>
          <p className="tx">{t('sign_in_tip')}</p>
        </>
      )}
      <div className="row">
        {state === 'failed' && (
          <Button kind="pri" busy={ask.isPending} onClick={go}>
            {t('try_again')}
          </Button>
        )}
        {state === 'done' && (
          <Button kind="pri" onClick={onClose}>
            {t('close')}
          </Button>
        )}
      </div>
    </Dialog>
  );
}
