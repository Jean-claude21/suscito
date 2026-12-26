import { Button, CopyLine, Dialog, Field, FormError, IconButton, Sure } from '@kete/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { t, when } from '../../i18n/index.ts';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { AssistantLogo, type Level, LevelChoice } from './level.tsx';
import './assistants.css';

interface AssistantJ {
  id: string;
  name: string;
  host: string | null;
  level: Level;
  used: string | null;
}

/** The assistants this person let into this company. */
export function Assistants() {
  const { id, path } = useCompany();
  const { data } = useQuery({
    queryKey: [id, 'assistants'],
    queryFn: () => call<{ address: string; assistants: AssistantJ[] }>('GET', `${path}/assistants`),
    // One has just been allowed in another tab.
    refetchOnWindowFocus: 'always',
  });
  const [adding, add] = useState(false);
  const [removing, remove] = useState<AssistantJ | null>(null);
  const gone = useDo<string>((path, id) => call('DELETE', `${path}/assistants/${id}`), {
    then: ['assistants'],
  });
  return (
    <section>
      <h2>{t('assistants')}</h2>
      <p className="lead">{t('assistants_tip')}</p>
      {!!data?.assistants.length && (
        <ul className="rl">
          {data.assistants.map((a) => (
            <li className="tl" key={a.id}>
              <AssistantLogo host={a.host} />
              <span>
                <b>{a.name}</b>
                <i>
                  {t(`may_${a.level}`)} ·{' '}
                  {a.used ? t('assistant_used', { when: when(a.used) }) : t('assistant_never')}
                </i>
              </span>
              <IconButton
                icon="trash"
                name={t('remove_place', { name: a.name })}
                onClick={() => remove(a)}
              />
            </li>
          ))}
        </ul>
      )}
      <div className="row more">
        <Button icon="plus" disabled={!data} onClick={() => add(true)}>
          {t('assistant_add')}
        </Button>
      </div>
      {adding && data && <Adding address={data.address} onClose={() => add(false)} />}
      {removing && (
        <Sure
          title={t('remove_place', { name: removing.name })}
          text={t('assistant_remove_tip')}
          action={t('remove')}
          onYes={() => gone.mutate(removing.id)}
          onClose={() => remove(null)}
        />
      )}
    </section>
  );
}

/** One address to give it; a key only for a program that cannot ask by itself. */
function Adding({ address, onClose }: { address: string; onClose(): void }) {
  const { mayWork } = useCompany();
  const [byKey, useKey] = useState(false);
  const [name, setName] = useState('');
  const [level, setLevel] = useState<Level>(mayWork ? 'propose' : 'read');
  const make = useDo<void, { key: string }>(
    (path) => call('POST', `${path}/assistants`, { name, level }),
    { then: ['assistants'], quiet: true },
  );
  return (
    <Dialog title={t('assistant_add')} onClose={onClose}>
      <ol className="num">
        <li>
          {t('assistant_how_1')}
          <CopyLine name={t('assistant_address')} value={address} />
        </li>
        <li>{byKey ? t('assistant_how_key') : t('assistant_how_2')}</li>
      </ol>
      {!byKey ? (
        <button type="button" className="lnk" onClick={() => useKey(true)}>
          {t('assistant_by_key')}
        </button>
      ) : make.data ? (
        <>
          <CopyLine name={t('assistant_key')} value={make.data.key} />
          <p className="warn">{t('shown_once')}</p>
          <p className="tx">{t('assistant_key_use')}</p>
        </>
      ) : (
        <form
          className="dlg-f"
          onSubmit={(e) => {
            e.preventDefault();
            make.mutate();
          }}
        >
          <Field label={t('its_name')}>
            <input
              className="inp"
              required
              maxLength={60}
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <LevelChoice value={level} onChange={setLevel} only={!mayWork} />
          <FormError error={make.error} />
          <div className="row">
            <Button type="submit" kind="pri" busy={make.isPending}>
              {t('assistant_make_key')}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
