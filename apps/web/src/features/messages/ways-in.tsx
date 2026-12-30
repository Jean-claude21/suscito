import { Button, CopyLine, Sure } from '@kete/ui';
import { useState } from 'react';
import { t } from '../../i18n/index.ts';
import { call, useDo } from '../../shared/api.ts';
import { OpenForms } from '../forms/index.ts';
import { Joined } from './joined.tsx';
import './ways-in.css';

/** How what people outside say comes in: by e-mail, or from any tool. */
export const WaysIn = () => (
  <section>
    <h2>{t('ways_in')}</h2>
    <p className="lead">{t('ways_in_tip')}</p>
    <Joined />
    <ByTool />
    <OpenForms />
  </section>
);

/** An address that any tool able to send a web request can call. */
function ByTool() {
  const [url, setUrl] = useState('');
  const [sure, ask] = useState(false);
  const open = useDo<void, { url: string }>((path) => call('POST', `${path}/door`));
  const go = () => open.mutate(undefined, { onSuccess: (made) => setUrl(made.url) });
  return (
    <div className="way">
      <h3>{t('message_door')}</h3>
      {url ? (
        <div className="how">
          <CopyLine name={t('message_door')} value={url} />
          <p className="warn">{t('shown_once')}</p>
          <p className="tx">{t('door_format')}</p>
          <pre>{`POST ${new URL(url).pathname.slice(0, 8)}…\ncontent-type: application/json\n\n{\n  "id": "…",\n  "from": "claire@exemple.org",\n  "subject": "…",\n  "text": "…"\n}`}</pre>
        </div>
      ) : (
        <>
          <p className="tx">{t('message_door_tip')}</p>
          <Button icon="plug" busy={open.isPending} onClick={() => ask(true)}>
            {t('make_address')}
          </Button>
        </>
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
    </div>
  );
}
