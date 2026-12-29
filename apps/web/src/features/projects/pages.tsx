import { Icon, IconButton, Part } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { type ProjectJ, useCompany } from '../../shared/api.ts';
import { inMenu, PAGE_ICON, useOpenApps } from '../../shared/apps.ts';
import { t } from '../../i18n/index.ts';
import { Editing } from '../../shared/editing.tsx';
import type { SaveProject } from './steps.tsx';

/** The pages of applications this project works with. Each one sees those open to them. */
export function ProjectPages({
  project,
  may,
  save,
}: {
  project: ProjectJ;
  may: boolean;
  save: SaveProject;
}) {
  const { id: company } = useCompany();
  const apps = useOpenApps();
  const [choosing, choose] = useState(false);
  const { pages: chosen } = project.definition;
  const open = (apps ?? []).flatMap((app) =>
    app.pages.flatMap((page) => (chosen.includes(page.id) ? [{ app, page }] : [])),
  );
  if (!apps || (!open.length && !(may && apps.length))) return null;
  return (
    <Part
      level="h2"
      title={t('project_pages')}
      action={
        may && (
          <IconButton
            small
            icon="pen"
            name={t('project_pick_pages')}
            onClick={() => choose(true)}
          />
        )
      }
    >
      {open.length ? (
        <div className="lines">
          {open.map(({ app, page }) => (
            <Link
              key={page.id}
              className="line"
              to="/c/$company/apps/$app/$page"
              params={{ company, app: app.id, page: page.id }}
            >
              <Icon name={PAGE_ICON[page.aim]} />
              <span>
                <b>{page.name}</b>
                <i>{app.name}</i>
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="tx">{t('project_no_page')}</p>
      )}
      {choosing && (
        <Choosing
          chosen={chosen}
          onClose={() => choose(false)}
          onSave={(pages) => save({ pages })}
        />
      )}
    </Part>
  );
}

function Choosing({
  chosen,
  onClose,
  onSave,
}: {
  chosen: string[];
  onClose(): void;
  onSave(pages: string[]): Promise<unknown>;
}) {
  const apps = useOpenApps() ?? [];
  // One that is closed to whoever chooses stays: others may see it.
  const [pages, set] = useState(chosen);
  return (
    <Editing
      may
      title={t('project_pick_pages')}
      ready={pages.length <= 20}
      onClose={onClose}
      onSave={() => onSave(pages)}
    >
      <p className="tx">{t('project_pages_tip')}</p>
      {apps.map((app) => (
        <fieldset key={app.id} className="in">
          <legend>{app.name}</legend>
          <div className="lines">
            {inMenu(app).map((page) => (
              <label key={page.id} className="line">
                <input
                  type="checkbox"
                  checked={pages.includes(page.id)}
                  onChange={(e) =>
                    set(e.target.checked ? [...pages, page.id] : pages.filter((p) => p !== page.id))
                  }
                />
                <Icon name={PAGE_ICON[page.aim]} />
                <span>
                  <b>{page.name}</b>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </Editing>
  );
}
