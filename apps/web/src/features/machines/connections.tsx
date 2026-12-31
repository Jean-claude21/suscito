import { PageHead } from '@kete/ui';
import { t } from '../../i18n/index.ts';
import { useCompany } from '../../shared/api.ts';
import { Assistants } from '../assistants/index.ts';
import { WaysIn } from '../messages/index.ts';
import { Services } from '../tools/index.ts';
import { Machines } from './machines.tsx';

/** What Suscito is joined to: services, places where agents think, assistants, and ways in. */
export function Connections() {
  const { mayManage } = useCompany();
  return (
    <>
      <PageHead title={t('nav_connections')} />
      <div className="sc">
        <div className="col w">
          <Services />
          <Machines />
          <Assistants />
          {mayManage && <WaysIn />}
        </div>
      </div>
    </>
  );
}
