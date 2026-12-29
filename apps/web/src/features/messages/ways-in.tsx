import { Button, CopyLine, Loading, Sure } from '@kete/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { t } from '../../i18n/index.ts';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { OpenForms } from '../forms/index.ts';
import './ways-in.css';

/** How what people outside say comes in: by e-mail, or from any tool. */
export function WaysIn() {
  const { id, path } = useCompany();
  const mail = useQuery({
    queryKey: [id, 'mail'],
    queryFn: () => call<{ offered: boolean; address: string | null }>('GET', `${path}/mail`),
  });
  return (
    <section>
      <h2>{t('ways_in')}</h2>
      <p className="lead">{t('ways_in_tip')}</p>
      {mail.isPending ? <Loading /> : mail.data?.offered && <ByMail address={mail.data.address} />}
      <ByTool />
      <OpenForms />
    </section>
  );
}

function ByMail({ address }: { address: string | null }) {
  const [sure, ask] = useState<'change' | 'remove' | null>(null);
  const options = { then: ['mail'] };
  const open = useDo<void>((path) => call('POST', `${path}/mail`), options);
  const close = useDo<void>((path) => call('DELETE', `${path}/mail`), options);
  return (
    <div className="way">
      <h3>{t('by_mail')}</h3>
      {address ? (
        <>
          <CopyLine name={t('mail_address')} value={address} />
          <p className="tx">{t('mail_address_tip')}</p>
          <div className="row">
            <Button busy={open.isPending} onClick={() => ask('change')}>
              {t('mail_change')}
            </Button>
            <Button kind="gh" busy={close.isPending} onClick={() => ask('remove')}>
              {t('mail_remove')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="tx">{t('by_mail_tip')}</p>
          <Button icon="mail" busy={open.isPending} onClick={() => open.mutate()}>
            {t('mail_make')}
          </Button>
        </>
      )}
      {sure && (
        <Sure
          title={t(`mail_${sure}`)}
          text={t(`mail_${sure}_tip`)}
          action={t(`mail_${sure}`)}
          onYes={() => (sure === 'change' ? open : close).mutate()}
          onClose={() => ask(null)}
        />
      )}
    </div>
  );
}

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
