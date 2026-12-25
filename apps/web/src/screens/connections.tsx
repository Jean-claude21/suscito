import { useState } from 'react';
import { call, client, useCompany, useDo } from '../api.ts';
import { t } from '../i18n/index.ts';
import { Button, CopyLine, PageHead, Seg, Sure } from '../ui/kit.tsx';

export function Connections() {
  const { mayManage } = useCompany();
  return (
    <>
      <PageHead title={t('nav_connections')} />
      <div className="sc">
        <div className="col w">
          <Machine />
          {mayManage && <MessageDoor />}
        </div>
      </div>
    </>
  );
}

/** What is known of each program. One that is not here is shown by its name. */
const KNOWN = {
  antigravity: {
    logo: '/logos/antigravity.svg',
    name: 'ai_antigravity',
    how: 'how_antigravity',
    signIn: 'agy acp --login',
    lines: 'SUSCITO_AGENTS=antigravity',
  },
  codex: {
    logo: '/logos/openai.svg',
    name: 'ai_codex',
    how: 'how_codex',
    signIn: 'codex login',
    lines: 'SUSCITO_AGENTS=codex',
  },
  other: {
    logo: null,
    name: 'ai_other',
    how: 'how_other',
    signIn: null,
    lines: 'SUSCITO_AGENTS=my-agent\nSUSCITO_COMMAND_MY_AGENT=["my-agent","acp"]',
  },
} as const;
type Choice = keyof typeof KNOWN;
const known = (id: string) => (id in KNOWN && id !== 'other' ? KNOWN[id as Choice] : undefined);

/** The person's own agent program, on their own machine, with their own subscription. */
function Machine() {
  const { me } = useCompany();
  const [token, setToken] = useState('');
  const [sure, ask] = useState(false);
  const [steps, showSteps] = useState(false);
  const [choice, choose] = useState<Choice | null>(null);
  const pair = useDo<void, { token: string }>(() => call('POST', '/v1/me/machine'));
  const m = me.machine;
  const state = !m
    ? 'none'
    : m.problem === 'signed_out'
      ? 'signed_out'
      : m.online
        ? 'online'
        : 'away';
  const agents = m?.agents ?? [];
  const open = !!token || state !== 'online' || steps;
  const first = agents.find((id) => known(id)) as Choice | undefined;
  const at = choice ?? first ?? 'antigravity';
  const program = KNOWN[at];
  const go = () =>
    pair.mutate(undefined, {
      onSuccess: (made) => {
        setToken(made.token);
        void client.invalidateQueries({ queryKey: ['me'] });
      },
    });
  return (
    <section>
      <h2>{t('your_ai')}</h2>
      <p className="lead">{t('your_ai_tip')}</p>
      <div className="rl">
        {(agents.length ? agents : [null]).map((id, i) => (
          <div className="tl" key={id ?? ''}>
            {id && known(id)?.logo && (
              <img src={known(id)!.logo!} alt="" width={24} height={24} className="logo" />
            )}
            <span>
              <b>{id ? (known(id) ? t(known(id)!.name) : id) : t(m ? 'ai_waiting' : 'ai_none')}</b>
              <i className={state === 'online' ? 'ok' : state === 'none' ? '' : 'warn'}>
                {i ? t('ai_order', { n: i + 1 }) : t(`machine_state_${state}`)}
              </i>
            </span>
            {i === 0 && (
              <Button
                kind={m ? 'gh' : 'pri'}
                busy={pair.isPending}
                onClick={() => (m ? ask(true) : go())}
              >
                {t(m ? 'new_key' : 'connect_it')}
              </Button>
            )}
          </div>
        ))}
      </div>
      {!open && (
        <p className="more">
          <Button onClick={() => showSteps(true)}>{t('ai_change')}</Button>
        </p>
      )}
      {open && (
        <div className="how">
          <h3>{t('how_machine')}</h3>
          <Seg
            name={t('ai_choose')}
            value={at}
            onChange={choose}
            options={[
              ['antigravity', 'Antigravity'],
              ['codex', 'Codex'],
              ['other', t('ai_other')],
            ]}
          />
          {at === 'other' && <p className="tx">{t('ai_other_tip')}</p>}
          <ol className="num">
            <li>
              {t(program.how)}
              {program.signIn && <CopyLine name={t('command')} value={program.signIn} />}
            </li>
            <li>
              {t('how_machine_2')}
              <CopyLine
                name={t('command')}
                value="git clone https://github.com/Jean-claude21/suscito && cd suscito && corepack pnpm install"
              />
            </li>
            <li>
              {t(m && !token ? 'how_machine_same' : 'how_machine_3')}
              {token ? (
                <>
                  <CopyLine
                    name="suscito.env"
                    value={`SUSCITO_URL=${location.origin}\nSUSCITO_MACHINE_TOKEN=${token}\n${program.lines}`}
                  />
                  <p className="warn">{t('shown_once')}</p>
                </>
              ) : m ? (
                <CopyLine name="suscito.env" value={program.lines} />
              ) : (
                <p className="tx">{t('key_first')}</p>
              )}
            </li>
            <li>
              {t('how_machine_4')}
              <CopyLine
                name={t('command')}
                value="node --env-file=suscito.env apps/machine/src/main.ts"
              />
            </li>
          </ol>
          <p className="tx">{t('ai_several')}</p>
          {at !== 'other' && (
            <p className="tx">
              {t('machine_limits')} {at === 'antigravity' && t('limits_antigravity')}
            </p>
          )}
        </div>
      )}
      {sure && (
        <Sure
          title={t('new_key')}
          text={t('new_key_tip')}
          action={t('new_key')}
          onYes={go}
          onClose={() => ask(false)}
        />
      )}
    </section>
  );
}

/** An address where messages arrive from any tool that can send one. */
function MessageDoor() {
  const [url, setUrl] = useState('');
  const [sure, ask] = useState(false);
  const open = useDo<void, { url: string }>((path) => call('POST', `${path}/door`));
  const go = () => open.mutate(undefined, { onSuccess: (made) => setUrl(made.url) });
  return (
    <section>
      <h2>{t('message_door')}</h2>
      <p className="lead">{t('message_door_tip')}</p>
      {url ? (
        <div className="how">
          <CopyLine name={t('message_door')} value={url} />
          <p className="warn">{t('shown_once')}</p>
          <p className="tx">{t('door_format')}</p>
          <pre>{`POST ${new URL(url).pathname.slice(0, 8)}…\ncontent-type: application/json\n\n{\n  "id": "…",\n  "from": "claire@exemple.org",\n  "subject": "…",\n  "text": "…"\n}`}</pre>
        </div>
      ) : (
        <Button icon="mail" busy={open.isPending} onClick={() => ask(true)}>
          {t('make_address')}
        </Button>
      )}
      {sure && (
        <Sure
          title={t('make_address')}
          text={t('make_address_tip')}
          action={t('make_address')}
          onYes={go}
          onClose={() => ask(false)}
        />
      )}
    </section>
  );
}
