import { Button, Field, FormError, Icon } from '@kete/ui';
import { AIMS, type Aim, missingFor, onBoard } from '@kete/views/fits';
import { Link, useNavigate } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { type ModelJ, useCompany, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { live } from '../base/index.ts';
import { useChange, type WholeApp } from './api.ts';
import { Drawing } from './drawings.tsx';
import { Head } from './setup.tsx';

/** A page is a purpose and a table. What the table does not allow is shown, with the reason. */
export function NewPage({ app }: { app: WholeApp }) {
  const { id: company } = useCompany();
  const { data: models = [] } = useModels();
  const own = models.filter((m) => app.models.includes(m.id));
  const others = models.filter((m) => !app.models.includes(m.id));
  const [chosen, choose] = useState<string>();
  const [aim, setAim] = useState<Aim>('list');
  const [name, setName] = useState('');
  const model = models.find((m) => m.id === chosen) ?? own[0] ?? others[0];
  const change = useChange(app.id, true);
  const go = useNavigate();
  const missing = (a: Aim) => missingFor(a, model && live(model));
  const at = missing(aim) ? AIMS.find((a) => !missing(a))! : aim;
  // A list is called after what it lists; the others after what they are for.
  const usual = at === 'list' && model ? model.name : t(`aim_${at}`);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    change.mutate(
      { do: 'page.add', name: name.trim() || usual, aim: at, ...(model && { model: model.id }) },
      {
        onSuccess: ({ page }) =>
          void go({
            to: '/c/$company/apps/$app/$page',
            params: { company, app: app.id, page: page! },
          }),
      },
    );
  };
  const group = (label: string, list: ModelJ[]) =>
    list.length > 0 && (
      <optgroup label={label}>
        {list.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </optgroup>
    );
  const back = { company, app: app.id, what: 'pages' };
  return (
    <>
      <Head
        app={app}
        title={t('add_page')}
        back={
          <Link
            className="ib"
            to="/c/$company/setup/$app/$what"
            params={back}
            aria-label={t('app_pages')}
          >
            <Icon name="left" />
          </Link>
        }
      />
      <div className="sc">
        <form className="col w" onSubmit={submit}>
          <div className="two1">
            <Field label={t('page_from')} help={t('page_from_tip')}>
              <select
                className="inp"
                value={model?.id ?? ''}
                onChange={(e) => choose(e.target.value)}
              >
                {!model && <option value="">{t('no_table')}</option>}
                {group(t('tables_of', { name: app.name }), own)}
                {group(t('tables_of_others'), others)}
              </select>
            </Field>
            <Field label={t('name_in_menu')}>
              <input
                className="inp"
                maxLength={60}
                placeholder={usual}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
          </div>
          <h2 id="aim-of">{t('page_aim')}</h2>
          <div className="aims" role="radiogroup" aria-labelledby="aim-of">
            {AIMS.map((a) => {
              const not = missing(a);
              return (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-checked={a === at}
                  aria-disabled={!!not}
                  className={a === at ? 'on' : ''}
                  onClick={() => !not && setAim(a)}
                >
                  <Drawing aim={a} />
                  <b>{t(`aim_${a}`)}</b>
                  <i>{t(not ? `aim_needs_${not}` : `aim_${a}_tip`)}</i>
                </button>
              );
            })}
          </div>
          {onBoard(at) && <p className="tx">{t('board_begins')}</p>}
          <FormError error={change.error} />
          <div className="row">
            <Button type="submit" kind="pri" busy={change.isPending}>
              {t('add_the_page')}
            </Button>
            <Link className="btn gh" to="/c/$company/setup/$app/$what" params={back}>
              {t('cancel')}
            </Link>
          </div>
        </form>
      </div>
    </>
  );
}
