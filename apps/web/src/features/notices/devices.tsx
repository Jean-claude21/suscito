import { Button, FormError } from '@kete/ui';
import { useState } from 'react';
import { t } from '../../i18n/index.ts';
import { keep, keptHere } from '../../shared/keep.ts';
import { useDevices } from './this-device.ts';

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
