import { Button, Dialog, Field, FormError, Icon, Seg, Sure } from '@kete/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { call, client } from '../../shared/api.ts';
import { HourChoice, myZone, town, WeekDays } from '../../shared/time.tsx';
import { useInstall } from './install.ts';
import { useDevices } from './this-device.ts';

type Way = 'device' | 'mail' | 'room';
type About = 'decision' | 'briefing' | 'message';
interface Settings {
  wishes: Record<About, Way[]>;
  hours: { from: number; to: number; days: number[] } | null;
}
interface SettingsJ extends Settings {
  room: { kind: string; name: string; failed: boolean } | null;
}
const KEY = ['me', 'notices'];
const again = () => client.invalidateQueries({ queryKey: KEY });
const WORK = { from: 8, to: 19, days: [1, 2, 3, 4, 5] };
const ROOMS: Record<string, { name: string; logo: string }> = {
  slack: { name: 'Slack', logo: '/logos/slack.svg' },
  discord: { name: 'Discord', logo: '/logos/discord.svg' },
  teams: { name: 'Teams', logo: '/logos/microsoft-teams.svg' },
  'google-chat': { name: 'Google Chat', logo: '/logos/google-chat.svg' },
};

/** In one's account: where one is told, of what, and when. */
export function Notices() {
  const { devices, here, standing, start, remove } = useDevices();
  const install = useInstall();
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: () => call<SettingsJ>('GET', '/v1/me/notices'),
  });
  const [adding, add] = useState(false);
  const [leaving, leave] = useState(false);
  const close = useMutation({ mutationFn: () => call('DELETE', '/v1/me/room'), onSettled: again });
  if (!standing || !data) return null;
  const { room } = data;
  const known = room && ROOMS[room.kind];
  const called = room && (room.name || known?.name || t('a_room'));
  return (
    <section className="ntc">
      <h2>{t('devices')}</h2>
      <p className="tx">
        {t(standing === 'off' || standing === 'on' ? 'devices_tip' : `devices_${standing}`)}
      </p>
      {(devices.length > 0 || room) && (
        <div className="lines">
          {devices.map((d) => (
            <div key={d.id} className="line">
              <Icon name="screen" />
              <span>
                <b>{d.name || t('a_device')}</b>
                {d.id === here?.id && <i>{t('this_device')}</i>}
              </span>
              <Button
                kind="gh"
                busy={remove.isPending && remove.variables.id === d.id}
                onClick={() => remove.mutate(d)}
              >
                {t('remove')}
              </Button>
            </div>
          ))}
          {room && (
            <div className="line">
              {known ? <img src={known.logo} alt={known.name} /> : <Icon name="chat" />}
              <span>
                <b>{called}</b>
                {room.failed && <i className="bad">{t('room_failed')}</i>}
              </span>
              <Button kind="gh" busy={close.isPending} onClick={() => leave(true)}>
                {t('remove')}
              </Button>
            </div>
          )}
        </div>
      )}
      <div className="row more">
        {standing === 'off' && (
          <Button kind="pri" busy={start.isPending} onClick={() => start.mutate()}>
            {t('tell_me_here')}
          </Button>
        )}
        {!room && (
          <Button icon="plus" onClick={() => add(true)}>
            {t('room_add')}
          </Button>
        )}
        {install && <Button onClick={() => void install()}>{t('install')}</Button>}
      </div>
      <FormError error={start.error ?? remove.error ?? close.error} />
      <Choices given={data} room={called} />
      {adding && <AddRoom onClose={() => add(false)} />}
      {leaving && (
        <Sure
          title={t('remove_place', { name: called! })}
          text={t('room_remove_tip')}
          action={t('remove')}
          onYes={() => close.mutate()}
          onClose={() => leave(false)}
        />
      )}
    </section>
  );
}

/** Kept at each touch: there is nothing to confirm. */
function Choices({ given, room }: { given: SettingsJ; room: string | null }) {
  const save = useMutation({
    mutationFn: ({ wishes, hours }: Settings) => call('POST', '/v1/me/notices', { wishes, hours }),
    onSettled: () => {
      // Several touches in a row: only the last one is read again.
      if (client.isMutating({ mutationKey: KEY }) === 1) return again();
    },
    mutationKey: KEY,
    scope: { id: 'notices' },
  });
  const { wishes, hours } = given;
  /** From what is kept now, not from what was drawn: two quick touches both count. */
  const set = (change: (now: Settings) => Partial<Settings>) => {
    void client.cancelQueries({ queryKey: KEY });
    const now = client.getQueryData<SettingsJ>(KEY) ?? given;
    const next = { wishes: now.wishes, hours: now.hours, ...change(now) };
    client.setQueryData<SettingsJ>(KEY, { ...now, ...next });
    save.mutate(next);
  };
  type Hours = NonNullable<Settings['hours']>;
  const setHours = (part: Partial<Hours>) =>
    set((now) => ({ hours: { ...(now.hours ?? WORK), ...part } }));
  const ways: [Way, string][] = [
    ['device', t('by_device')],
    ['mail', t('email')],
    ...(room ? [['room', room] as [Way, string]] : []),
  ];
  return (
    <>
      <table className="wsh">
        <thead>
          <tr>
            <th scope="col">{t('told_what')}</th>
            {ways.map(([way, name]) => (
              <th key={way} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(['decision', 'briefing', 'message'] as const).map((about) => (
            <tr key={about}>
              <th scope="row">{t(`told_${about}`)}</th>
              {ways.map(([way, name]) => (
                <td key={way}>
                  {(about !== 'message' || way !== 'mail') && (
                    <label>
                      <input
                        type="checkbox"
                        aria-label={`${t(`told_${about}`)}, ${name}`}
                        checked={wishes[about].includes(way)}
                        onChange={(e) =>
                          set(({ wishes }) => ({
                            wishes: {
                              ...wishes,
                              [about]: e.target.checked
                                ? [...wishes[about], way]
                                : wishes[about].filter((w) => w !== way),
                            },
                          }))
                        }
                      />
                    </label>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="tx">{t('mail_last')}</p>
      <div className="hrs">
        <Seg
          name={t('told_when')}
          value={hours ? 'some' : 'any'}
          onChange={(v) => set(() => ({ hours: v === 'some' ? WORK : null }))}
          options={[
            ['any', t('told_any')],
            ['some', t('told_some')],
          ]}
        />
        {hours && (
          <>
            <WeekDays
              days={hours.days}
              // The last one stays: without a day, one would never be told.
              onChange={(days) => days.length && setHours({ days })}
            />
            <div className="two">
              <Field label={t('from_hour')}>
                <HourChoice
                  value={hours.from}
                  not={hours.to}
                  onChange={(from) => setHours({ from })}
                />
              </Field>
              <Field label={t('to_hour')}>
                <HourChoice value={hours.to} not={hours.from} onChange={(to) => setHours({ to })} />
              </Field>
            </div>
            <p className="tx">
              {t('hour_of', { zone: town(myZone()) })} {t('told_later')}
            </p>
          </>
        )}
      </div>
      <FormError error={save.error} />
    </>
  );
}

function AddRoom({ onClose }: { onClose(): void }) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const open = useMutation({
    mutationFn: () => call('POST', '/v1/me/room', { url: url.trim(), name }),
    onSuccess: async () => {
      await again();
      onClose();
    },
  });
  const send = (e: FormEvent) => {
    e.preventDefault();
    open.mutate();
  };
  return (
    <Dialog title={t('room_add')} onClose={onClose}>
      <form className="dlg-f" onSubmit={send}>
        <p className="rms">
          {Object.values(ROOMS).map((r) => (
            <span key={r.name}>
              <img src={r.logo} alt="" />
              {r.name}
            </span>
          ))}
        </p>
        <Field label={t('room_address')} help={t('room_how')}>
          <input
            className="inp"
            type="url"
            required
            autoFocus
            maxLength={2000}
            placeholder="https://"
            autoComplete="off"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </Field>
        <Field label={t('its_name')}>
          <input
            className="inp"
            maxLength={60}
            placeholder={t('room_name_as')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <p className="tx">{t('room_read')}</p>
        <FormError error={open.error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={open.isPending}>
            {t('room_try')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
