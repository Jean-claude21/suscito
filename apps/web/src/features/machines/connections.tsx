import { Button, CopyLine, PageHead, Sure } from '@kete/ui';
import { useState } from 'react';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Assistants } from '../assistants/index.ts';
import { Services } from '../tools/index.ts';
import { Machines } from './machines.tsx';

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
          {mayManage && <MessageDoor />}
        </div>
      </div>
    </>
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
