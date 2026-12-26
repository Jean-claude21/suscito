import { Button, FormError, Icon } from '@kete/ui';
import { useState } from 'react';
import { t } from '../../i18n/index.ts';
import { keep, keptHere } from '../../shared/keep.ts';
import { useInstall } from './install.ts';
import { useDevices } from './this-device.ts';

/** In one's account: this device, then the others. */
export function Devices() {
  const { devices, here, standing, start, remove } = useDevices();
  const install = useInstall();
  if (!standing) return null;
  return (
    <>
      <h2>{t('devices')}</h2>
      <p className="tx">
        {t(standing === 'off' || standing === 'on' ? 'devices_tip' : `devices_${standing}`)}
      </p>
      <div className="row">
        {standing === 'off' && (
          <Button kind="pri" busy={start.isPending} onClick={() => start.mutate()}>
            {t('tell_me_here')}
          </Button>
        )}
        {install && <Button onClick={() => void install()}>{t('install')}</Button>}
      </div>
      <FormError error={start.error ?? remove.error} />
      {devices.length > 0 && (
        <div className="lines dvs">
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
        </div>
      )}
    </>
  );
}

/** Once, on a phone: it is there that one is away. */
export function InviteDevice() {
  const { standing, start } = useDevices();
  const [later, setLater] = useState(() => keptHere('notices') === 'later');
  const wanted = standing === 'off' || standing === 'install';
  if (later || !wanted || !matchMedia('(pointer: coarse)').matches) return null;
  const wait = () => {
    keep('notices', 'later');
    setLater(true);
  };
  return (
    <section className="gu dvi">
      <span>
        <b>{t('invite_device')}</b>
        <p>{t(standing === 'install' ? 'devices_install' : 'invite_device_tip')}</p>
        <FormError error={start.error} />
        <span className="row">
          {standing === 'off' && (
            <Button kind="pri" busy={start.isPending} onClick={() => start.mutate()}>
              {t('tell_me_here')}
            </Button>
          )}
          <Button onClick={wait}>{t('not_now')}</Button>
        </span>
      </span>
    </section>
  );
}
