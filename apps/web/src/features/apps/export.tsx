import { Button, Dialog, Field, FormError, Loading } from '@kete/ui';
import { type FormEvent, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { call, useBoards, useDo, useModels } from '../../shared/api.ts';
import { useTeam } from '../../shared/team.tsx';
import type { AppFile, Look } from './api.ts';
import { Contents } from './install.tsx';

type Group = 'agents' | 'teams' | 'models' | 'boards';

/** One chooses, sees exactly what leaves, then keeps the file. */
export function Exporting({ onClose }: { onClose(): void }) {
  const { work } = useTeam();
  const models = useModels();
  const boards = useBoards();
  // Everything, less what one takes out: what is forgotten would be missed only once elsewhere.
  const [without, leave] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [about, setAbout] = useState('');
  const pack = useDo<object, { file: AppFile; look: Look }>(
    (path, picked) => call('POST', `${path}/apps/pack`, picked),
    { quiet: true },
  );
  if (!work || !models.data || !boards.data)
    return (
      <Dialog title={t('app_export')} onClose={onClose}>
        <Loading />
      </Dialog>
    );
  const groups: [Group, string, { id: string; name: string }[]][] = [
    [
      'agents',
      t('app_kind_agent'),
      work.agents.map((a) => ({ id: a.id, name: a.definition.name })),
    ],
    ['teams', t('app_kind_team'), work.teams.map((a) => ({ id: a.id, name: a.definition.name }))],
    ['models', t('app_kind_model'), models.data.map(({ id, name }) => ({ id, name }))],
    [
      'boards',
      t('app_kind_board'),
      boards.data.filter((b) => !b.private).map(({ id, name }) => ({ id, name })),
    ],
  ];
  const picked = Object.fromEntries(
    groups.map(([group, , list]) => [
      group,
      list.map((x) => x.id).filter((id) => !without.includes(id)),
    ]),
  );
  const see = (e: FormEvent) => {
    e.preventDefault();
    pack.mutate({ name, about, ...picked });
  };
  if (pack.data) return <Leaving {...pack.data} back={() => pack.reset()} onClose={onClose} />;
  return (
    <Dialog title={t('app_export')} onClose={onClose}>
      <form className="dlg-f" onSubmit={see}>
        <Field label={t('app_name')}>
          <input
            className="inp"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label={t('app_about')}>
          <textarea
            className="inp"
            rows={2}
            maxLength={1000}
            value={about}
            onChange={(e) => setAbout(e.target.value)}
          />
        </Field>
        {groups
          .filter(([, , list]) => list.length > 0)
          .map(([group, title, list]) => (
            <fieldset key={group} className="opts">
              <legend>{title}</legend>
              {list.map((x) => (
                <label key={x.id} className="yes">
                  <input
                    type="checkbox"
                    checked={!without.includes(x.id)}
                    onChange={(e) =>
                      leave(
                        e.target.checked ? without.filter((id) => id !== x.id) : [...without, x.id],
                      )
                    }
                  />
                  <span>{x.name}</span>
                </label>
              ))}
            </fieldset>
          ))}
        <p className="tx">{t('app_brings')}</p>
        <FormError error={pack.error} />
        <div className="row">
          <Button kind="pri" type="submit" busy={pack.isPending}>
            {t('app_see_file')}
          </Button>
          <Button onClick={onClose}>{t('cancel')}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function Leaving({
  file,
  look,
  back,
  onClose,
}: {
  file: AppFile;
  look: Look;
  back(): void;
  onClose(): void;
}) {
  const save = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `${file.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'suscito'}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onClose();
  };
  return (
    <Dialog title={file.name} onClose={onClose}>
      <p className="tx">{t('app_leaves')}</p>
      <Contents look={look} />
      <div className="row">
        <Button kind="pri" icon="download" onClick={save}>
          {t('app_save_file')}
        </Button>
        <Button onClick={back}>{t('back')}</Button>
      </div>
    </Dialog>
  );
}
