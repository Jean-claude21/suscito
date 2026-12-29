// Every table and every board of the company, whatever the applications: for whoever looks after them.
import { Button, Icon, Loading } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useBoards, useCompany, useModels } from '../../shared/api.ts';
import { useOpenApps } from '../../shared/apps.ts';
import { t } from '../../i18n/index.ts';
import { live, ModelForm } from '../base/index.ts';
import { BoardForm } from '../views/index.ts';

export function AllTables() {
  const { id: company } = useCompany();
  const { data: models } = useModels();
  const { data: boards = [] } = useBoards();
  const apps = useOpenApps();
  const go = useNavigate();
  const [making, make] = useState<'model' | 'board' | null>(null);
  const close = () => make(null);
  if (!models || !apps) return <Loading />;
  const used = (id: string) => apps.filter((a) => a.models.includes(id)).map((a) => a.name);
  const taken = apps.flatMap((a) => a.pages.map((p) => p.board));
  const free = boards.filter((b) => !taken.includes(b.id));
  return (
    <>
      <p className="lead">{t('all_tables_tip')}</p>
      <div className="row do1">
        <Button icon="plus" onClick={() => make('model')}>
          {t('new_model')}
        </Button>
        {models.length > 0 && (
          <Link className="btn" to="/c/$company/base/diagram" params={{ company }}>
            <Icon name="map" size={15} />
            <span>{t('base_diagram')}</span>
          </Link>
        )}
      </div>
      <div className="lines1">
        {models.map((m) => {
          const names = used(m.id);
          return (
            <Link
              key={m.id}
              className="ln1"
              to="/c/$company/base/$model"
              params={{ company, model: m.id }}
              search={{ raw: true }}
            >
              <Icon name="table" />
              <span>
                <b>{m.name}</b>
                <i>
                  {[
                    t('n_fields', { n: live(m).length }),
                    names.length ? t('in_apps', { names: names.join(', ') }) : t('in_no_app'),
                  ].join(' · ')}
                </i>
              </span>
              <Icon name="right" size={14} />
            </Link>
          );
        })}
      </div>
      {!models.length && <p className="tx">{t('no_model')}</p>}
      <h2>{t('free_boards')}</h2>
      <p className="tx">{t('free_boards_tip')}</p>
      {free.length > 0 && (
        <div className="lines1">
          {free.map((b) => (
            <Link
              key={b.id}
              className="ln1"
              to="/c/$company/boards/$board"
              params={{ company, board: b.id }}
            >
              <Icon name={b.private ? 'lock' : 'boards'} />
              <b>{b.name}</b>
              <Icon name="right" size={14} />
            </Link>
          ))}
        </div>
      )}
      <Button icon="plus" onClick={() => make('board')}>
        {t('new_board')}
      </Button>
      {making === 'model' && (
        <ModelForm
          onClose={close}
          onDone={(model) =>
            void go({
              to: '/c/$company/base/$model',
              params: { company, model },
              search: { raw: true },
            })
          }
        />
      )}
      {making === 'board' && (
        <BoardForm
          onClose={close}
          onDone={(b) =>
            void go({ to: '/c/$company/boards/$board', params: { company, board: b.id } })
          }
        />
      )}
    </>
  );
}
