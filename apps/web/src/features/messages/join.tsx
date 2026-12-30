// Joining an address: which one, sending its messages on, and the trial that proves it.
import { Button, clock, CopyLine, Field, FormError, Icon, Loading, PageHead } from '@kete/ui';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { type FormEvent, useEffect, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { call, useCompany, useDo } from '../../shared/api.ts';
import './letters.css';
import { type Box, useBoxes, type Via } from './data.ts';
import { ViaLogo } from './joined.tsx';
import { ReaderPick } from './reader.tsx';

const VIAS: Via[] = ['gmail', 'outlook', 'other'];
const PLACE: Partial<Record<Via, string>> = {
  gmail: 'https://mail.google.com/mail/u/0/#settings/fwdandpop',
  outlook: 'https://outlook.live.com/mail/0/options/mail/forwarding',
};
type Step = 1 | 2 | 3;

export const BackToConnections = () => {
  const { id: company } = useCompany();
  return (
    <Link
      className="ib"
      to="/c/$company/connections"
      params={{ company }}
      aria-label={t('nav_connections')}
      title={t('nav_connections')}
    >
      <Icon name="left" />
    </Link>
  );
};

export function JoinAddress() {
  const { box: id } = useSearch({ strict: false }) as { box?: string };
  const { data } = useBoxes();
  const box = data?.boxes.find((b) => b.id === id);
  const [chosen, choose] = useState<Step>();
  if (!data) return <Loading />;
  const step: Step = !box ? 1 : box.state === 'tried' ? 3 : (chosen ?? 2);
  return (
    <>
      <PageHead title={t('join_address')} back={<BackToConnections />} />
      <div className="sc">
        <div className="col w ed jn">
          <ol className="stage">
            {(['join_1', 'join_2', 'join_3'] as const).map((key, i) => {
              const n = (i + 1) as Step;
              const past = n < step;
              return (
                <li key={key} className={past ? 'past' : n === step ? 'now' : ''}>
                  <button
                    type="button"
                    disabled={!past}
                    aria-current={n === step ? 'step' : undefined}
                    onClick={() => choose(n)}
                  >
                    {past && <Icon name="check" size={13} />}
                    {t(key)}
                  </button>
                </li>
              );
            })}
          </ol>
          {step === 1 ? (
            <Which box={box} onNext={() => choose(2)} />
          ) : step === 2 ? (
            <SendOn box={box!} onNext={() => choose(3)} />
          ) : (
            <Trial key={box!.id} box={box!} />
          )}
        </div>
      </div>
    </>
  );
}

function Which({ box, onNext }: { box: Box | undefined; onNext(): void }) {
  const { id: company } = useCompany();
  const go = useNavigate();
  const [via, setVia] = useState<Via>(box?.via ?? 'gmail');
  const add = useDo<object, { id: string }>((path, given) => call('POST', `${path}/mail`, given), {
    then: ['mail'],
    quiet: true,
  });
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const address = String(new FormData(e.currentTarget).get('address'));
    add.mutate(
      { address, via },
      {
        onSuccess: (made) => {
          onNext();
          void go({
            to: '/c/$company/connections/mail/new',
            params: { company },
            search: { box: made.id },
            replace: true,
          });
        },
      },
    );
  };
  return (
    <form className="ed" onSubmit={send}>
      <Field label={t('address_they_write_to')} help={t('address_they_write_to_tip')}>
        <input
          className="inp"
          name="address"
          type="email"
          required
          maxLength={254}
          autoFocus
          defaultValue={box?.address}
          placeholder={t('address_example')}
        />
      </Field>
      <fieldset className="in vias">
        <legend>{t('where_is_it')}</legend>
        {VIAS.map((v) => (
          <label key={v} className="opt1">
            <input type="radio" name="via" checked={via === v} onChange={() => setVia(v)} />
            <ViaLogo via={v} />
            <b>{t(`via_${v}`)}</b>
          </label>
        ))}
      </fieldset>
      <FormError error={add.error} />
      <div className="row">
        <Button type="submit" kind="pri" busy={add.isPending}>
          {t('continue')}
        </Button>
      </div>
    </form>
  );
}

const useTrial = (box: Box) =>
  useDo<void>((path) => call('POST', `${path}/mail/${box.id}/trial`), { then: ['mail'] });

function SendOn({ box, onNext }: { box: Box; onNext(): void }) {
  const trial = useTrial(box);
  const place = PLACE[box.via];
  return (
    <>
      <p>{t('send_on_to', { address: box.address })}</p>
      <CopyLine name={t('send_on_address')} value={box.to} />
      <ol className="how1">
        {t(`send_on_${box.via}`)
          .split('\n')
          .map((line) => (
            <li key={line}>{line}</li>
          ))}
      </ol>
      {place && (
        <a className="lnk" href={place} target="_blank" rel="noreferrer">
          {t('open_its_settings', { name: t(`via_${box.via}`) })}
        </a>
      )}
      {box.confirm ? (
        <Confirm confirm={box.confirm} />
      ) : (
        box.via === 'gmail' && <p className="tx">{t('code_will_show')}</p>
      )}
      <p className="tx">{t('nothing_read_yet')}</p>
      <div className="row">
        <Button
          kind="pri"
          busy={trial.isPending}
          onClick={() => trial.mutate(undefined, { onSuccess: onNext })}
        >
          {t('done_try_it')}
        </Button>
      </div>
    </>
  );
}
const Confirm = ({ confirm }: { confirm: NonNullable<Box['confirm']> }) => (
  <div className="todo1" role="status">
    <Icon name="shield" />
    <span>
      <b>{t('google_code', { code: confirm.code })}</b>
      <i>{t('google_code_tip')}</i>
    </span>
    {confirm.link && (
      <a className="btn" href={confirm.link} target="_blank" rel="noreferrer">
        {t('confirm_at_google')}
      </a>
    )}
  </div>
);

function Trial({ box }: { box: Box }) {
  const { id: company } = useCompany();
  const go = useNavigate();
  const trial = useTrial(box);
  const [reader, setReader] = useState<string | null>();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const later = setTimeout(() => setSlow(true), 60_000);
    return () => clearTimeout(later);
  }, []);
  const begin = useDo<{ reader: string | null }>(
    (path, given) => call('POST', `${path}/mail/${box.id}/begin`, given),
    { then: ['mail', 'work'] },
  );
  if (box.state !== 'tried')
    return (
      <>
        <p className="doing1" role="status">
          <Icon name="clock" />
          {t('trial_left', { address: box.address })}
        </p>
        {box.confirm && <Confirm confirm={box.confirm} />}
        {slow && <p className="tx">{t('trial_slow')}</p>}
        <div className="row">
          <Button busy={trial.isPending} onClick={() => trial.mutate()}>
            {t('try_once_more')}
          </Button>
        </div>
      </>
    );
  return (
    <>
      <div className="todo1" role="status">
        <Icon name="check" />
        <span>
          <b>{t('trial_came', { at: clock(box.tried!) })}</b>
          <i>{t('trial_came_tip', { address: box.address })}</i>
        </span>
      </div>
      <ReaderPick value={reader} onChange={setReader} />
      <div className="row">
        <Button
          kind="pri"
          busy={begin.isPending}
          disabled={reader === undefined}
          onClick={() =>
            begin.mutate(
              { reader: reader ?? null },
              {
                onSuccess: () =>
                  void go({
                    to: '/c/$company/connections/mail/$box',
                    params: { company, box: box.id },
                    replace: true,
                  }),
              },
            )
          }
        >
          {t('begin_reading')}
        </Button>
      </div>
    </>
  );
}
