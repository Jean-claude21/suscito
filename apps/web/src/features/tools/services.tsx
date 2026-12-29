import { Button, Dialog, Field, FormError, Icon, Sure } from '@kete/ui';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { ApiError, call, useCompany, useDo } from '../../shared/api.ts';
import { type ServiceJ, useServices } from './api.ts';
import { useTeam } from '../../shared/team.tsx';
import { has, t } from '../../i18n/index.ts';
import { KNOWN, type Known, logoOf } from './known.ts';
import { Settings } from './settings.tsx';
import './tools.css';

export const ServiceLogo = ({ host }: { host: string }) => {
  const logo = logoOf(host);
  return logo ? (
    <img src={logo} alt="" width={20} height={20} className="logo" />
  ) : (
    <Icon name="plug" size={20} />
  );
};

/** What people connected: what is theirs, and what is shared with them. */
export function Services() {
  const { id: company, path, me, mayWork, mayManage } = useCompany();
  const { who } = useTeam();
  const { data: services = [] } = useServices();
  // What a service answered, when it sends the person back here.
  const back = useSearch({ strict: false }) as { linked?: string; problem?: string };
  const navigate = useNavigate();
  const [adding, add] = useState(false);
  const [opened, open] = useState<string | null>(null);
  const [removing, remove] = useState<ServiceJ | null>(null);
  const renew = useDo<string, { go?: string }>(
    (_, id) => call('POST', `${path}/tools/${id}/renew`),
    {
      then: ['tools'],
    },
  );
  const gone = useDo<string>((_, id) => call('DELETE', `${path}/tools/${id}`), { then: ['tools'] });
  const forget = () =>
    void navigate({
      to: '/c/$company/connections',
      params: { company },
      search: {},
      replace: true,
    });
  const shown = services.find((s) => s.id === (opened ?? back.linked) && s.owner === me.id);
  const problem = `error_${back.problem}`;
  const again = (id: string) =>
    renew.mutate(id, { onSuccess: ({ go }) => void (go && location.assign(go)) });
  return (
    <section>
      <h2>{t('services')}</h2>
      <p className="lead">{t('services_tip')}</p>
      {back.problem && (
        <p className="warn" role="alert">
          {t(has(problem) ? problem : 'error_sign_in_failed')}
        </p>
      )}
      {!!services.length && (
        <ul className="rl">
          {services.map((s) => {
            const mine = s.owner === me.id;
            return (
              <li className="tl" key={s.id}>
                <ServiceLogo host={s.host} />
                <span>
                  <b>{s.name}</b>
                  <i className={s.state === 'lost' ? 'warn' : ''}>
                    {s.state === 'lost'
                      ? t('service_lost')
                      : mine
                        ? t(s.shared ? 'for_all' : 'for_me')
                        : t('service_by', { who: who(s.owner)?.name ?? t('someone_gone') })}
                  </i>
                </span>
                {mine && s.state === 'lost' && (
                  <Button kind="pri" busy={renew.isPending} onClick={() => again(s.id)}>
                    {t('connect_again')}
                  </Button>
                )}
                {mine ? (
                  <Button
                    onClick={() => open(s.id)}
                    aria-label={t('settle_service', { name: s.name })}
                  >
                    {t('settle')}
                  </Button>
                ) : (
                  mayManage && (
                    <Button
                      onClick={() => remove(s)}
                      aria-label={t('remove_place', { name: s.name })}
                    >
                      {t('remove')}
                    </Button>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
      {mayWork && (
        <div className="row more">
          <Button icon="plus" onClick={() => add(true)}>
            {t('connect_service')}
          </Button>
        </div>
      )}
      {adding && (
        <Connect
          onClose={() => add(false)}
          onDone={(id) => {
            add(false);
            open(id);
          }}
        />
      )}
      {shown && (
        <Settings
          key={shown.id}
          service={shown}
          fresh={!opened}
          onRemove={() => remove(shown)}
          onClose={() => {
            open(null);
            if (back.linked) forget();
          }}
        />
      )}
      {removing && (
        <Sure
          title={t('remove_place', { name: removing.name })}
          text={t('remove_service_tip')}
          action={t('remove')}
          onYes={() => {
            open(null);
            if (back.linked) forget();
            gone.mutate(removing.id);
          }}
          onClose={() => remove(null)}
        />
      )}
    </section>
  );
}

/** A known service, by its name; or any other, by its address. */
function Connect({ onClose, onDone }: { onClose(): void; onDone(id: string): void }) {
  const [other, setOther] = useState(false);
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const go = useDo<
    { url: string; name?: string; key?: string },
    { connection: string; go?: string }
  >((path, given) => call('POST', `${path}/tools`, given), { then: ['tools'], quiet: true });
  const send = (given: Parameters<typeof go.mutate>[0]) =>
    go.mutate(given, {
      onSuccess: ({ connection, go: page }) => (page ? location.assign(page) : onDone(connection)),
    });
  // The page of the service is on its way: nothing else is to be pressed.
  const leaving = go.isPending || !!go.data?.go;
  const needsKey = go.error instanceof ApiError && /^key_/.test(go.error.code);
  const pick = (k: Known) => send({ url: k.url, name: k.name });
  return (
    <Dialog title={t('connect_service')} onClose={onClose}>
      {!other ? (
        <>
          <p>{t('connect_service_tip')}</p>
          <ul className="svs">
            {KNOWN.map((k) => (
              <li key={k.name}>
                <button type="button" className="svc" disabled={leaving} onClick={() => pick(k)}>
                  <img src={k.logo} alt="" width={20} height={20} className="logo" />
                  {k.name}
                </button>
              </li>
            ))}
          </ul>
          <p role="status" className="tx">
            {leaving && t('service_opening')}
          </p>
          <FormError error={go.error} />
          <div className="row">
            <Button
              onClick={() => {
                go.reset();
                setOther(true);
              }}
            >
              {t('other_service')}
            </Button>
          </div>
        </>
      ) : (
        <form
          className="ed"
          onSubmit={(e) => {
            e.preventDefault();
            send({ url, ...(name.trim() && { name }), ...(key.trim() && { key }) });
          }}
        >
          <p>{t('other_service_tip')}</p>
          <Field label={t('service_address')}>
            <input
              className="inp"
              type="url"
              required
              placeholder="https://…/mcp"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </Field>
          <Field label={t('service_name')}>
            <input
              className="inp"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label={t('service_key')}>
            <input
              className="inp"
              type="password"
              autoComplete="off"
              required={needsKey}
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </Field>
          <p className="tx">{t('service_key_tip')}</p>
          <FormError error={go.error} />
          <div className="row">
            <Button type="submit" kind="pri" busy={leaving}>
              {t('connect')}
            </Button>
            <Button kind="gh" onClick={() => setOther(false)}>
              {t('back')}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
