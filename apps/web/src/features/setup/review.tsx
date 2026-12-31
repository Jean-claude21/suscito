// What would be made, all of it, before anything is: one reads it, and corrects it.
import { Button, Field, FormError, IconButton, Loading, PageHead, Seg, tell } from '@kete/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type FormEvent, type ReactNode, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { call, useCompany, useDo } from '../../shared/api.ts';
import type { AppFile, Look, Reused } from './api.ts';
import { Drawing } from './drawings.tsx';

export function Reviewing({ file, onBack }: { file: AppFile; onBack(): void }) {
  const { id, path } = useCompany();
  const go = useNavigate();
  const [chosen, reuse] = useState<Reused | null>(null);
  const [without, leave] = useState<string[]>([]);
  const [name, setName] = useState(file.name);
  const [all, open] = useState(false);
  const asked = (reused: Reused) => ({
    queryKey: [id, 'apps', 'look', file, reused],
    queryFn: () => call<Look>('POST', `${path}/apps/look`, { file, reused }),
    retry: false,
  });
  const first = useQuery(asked({}));
  // What it can lean on here is chosen beforehand: one may say no.
  const reused = chosen ?? (first.data ? leaning(first.data) : {});
  const look = useQuery({
    ...asked(reused),
    enabled: !!first.data,
    placeholderData: keepPreviousData,
  });
  const install = useDo<void, { id: string }>(
    (path) => call('POST', `${path}/apps`, { file, reused, without, name, open: all }),
    { then: ['apps', 'menu', 'work', 'models', 'views', 'boards', 'rights'], quiet: true },
  );
  const seen = look.data ?? first.data;
  const error = first.error ?? look.error;
  const left = seen?.pages.filter((p) => !without.includes(p.id)) ?? [];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    install.mutate(undefined, {
      onSuccess: (made) => {
        tell(t('app_installed', { name }));
        void go({ to: '/c/$company/apps/$app', params: { company: id, app: made.id } });
      },
    });
  };
  const back = <IconButton icon="left" name={t('back')} onClick={onBack} />;
  if (!seen)
    return (
      <>
        <PageHead title={t('review_app')} back={back} />
        <div className="sc">
          <div className="col w">{error ? <FormError error={error} /> : <Loading />}</div>
        </div>
      </>
    );
  const nameOf = (m: Look['models'][number]) => file.models.find((x) => x.id === m.id)!.name;
  const pick = (m: Look['models'][number], label: string, none: string, use: Texts) => (
    <label key={m.id} className="reu">
      <span>{label}</span>
      <select
        className="inp"
        value={reused[m.id] ?? ''}
        onChange={({ target: { value } }) => {
          const { [m.id]: _, ...rest } = reused;
          reuse(value ? { ...rest, [m.id]: value } : rest);
        }}
      >
        <option value="">{none}</option>
        {m.fits.map((f) => (
          <option key={f.id} value={f.id}>
            {t(use, { name: f.name })}
          </option>
        ))}
      </select>
    </label>
  );
  const fitting = seen.models.filter((m) => m.fits.length > 0);
  const missing = seen.models.filter((m) => m.guest && !m.fits.length);
  const brings = seen.agents.length + seen.attributions.length > 0;
  return (
    <form className="whole1" onSubmit={submit}>
      <PageHead title={t('review_app')} back={back}>
        <Button
          type="submit"
          kind="pri"
          busy={install.isPending}
          disabled={
            !look.data ||
            look.isError ||
            look.isPlaceholderData ||
            (!left.length && !!seen.pages.length)
          }
        >
          {t('create_app')}
        </Button>
      </PageHead>
      <div className="sc">
        <div className="col w">
          <FormError error={install.error ?? error} />
          {seen.about && <p className="lead">{seen.about}</p>}
          <div className="two1">
            <Field label={t('called')}>
              <input
                className="inp"
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <div className="fd">
              <span>{t('who_will_see')}</span>
              <Seg
                name={t('who_will_see')}
                value={all ? 'all' : 'me'}
                onChange={(who) => open(who === 'all')}
                options={[
                  ['me', t('me_first')],
                  ['all', t('for_all')],
                ]}
              />
              <small className="tx">{t(all ? 'opened_to_all_tip' : 'me_first_tip')}</small>
            </div>
          </div>
          <h2>{t('its_pages')}</h2>
          <ul className="pgs1 pln">
            {seen.pages.map((p) => {
              const on = !without.includes(p.id);
              return (
                <li key={p.id} className={on ? '' : 'offr'}>
                  <label>
                    <Drawing aim={p.aim} />
                    <span className="pg-n">
                      <b>{p.name}</b>
                      <i>{t(`aim_${p.aim}_tip`)}</i>
                    </span>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() =>
                        leave(on ? [...without, p.id] : without.filter((id) => id !== p.id))
                      }
                    />
                  </label>
                </li>
              );
            })}
          </ul>
          <h2>{t('what_it_brings')}</h2>
          <Contents
            look={seen}
            guests={
              <>
                {fitting
                  .filter((m) => m.guest)
                  .map((m) => pick(m, nameOf(m), t('app_unlinked'), 'app_link_to'))}
                {missing.length > 0 && (
                  <p>{t('app_guests_missing', { names: missing.map((m) => m.name).join(', ') })}</p>
                )}
              </>
            }
          >
            {fitting
              .filter((m) => !m.guest)
              .map((m) =>
                pick(m, t('app_reuse', { name: nameOf(m) }), t('app_new_model'), 'app_use_model'),
              )}
          </Contents>
          {brings && <p className="tx">{t('app_asks_first')}</p>}
        </div>
      </div>
    </form>
  );
}

type Texts = 'app_use_model' | 'app_link_to';
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
/** For each table of another application, the one here of the same name, or the only one that fits. */
function leaning(look: Look): Reused {
  return Object.fromEntries(
    look.models.flatMap((m) => {
      if (!m.guest) return [];
      const same = m.fits.find((f) => plain(f.name) === plain(m.name));
      const one = same ?? (m.fits.length === 1 ? m.fits[0] : undefined);
      return one ? [[m.id, one.id]] : [];
    }),
  );
}

/** What an application holds, in words; `guests`: how it is linked to what is not its own. */
export function Contents({
  look,
  children,
  guests,
}: {
  look: Look;
  children?: ReactNode;
  guests?: ReactNode;
}) {
  const own = look.models.filter((m) => !m.guest);
  const others = look.models.filter((m) => m.guest);
  return (
    <dl className="roles app-in">
      {look.agents.length > 0 && (
        <div>
          <dt>{t('app_kind_agent')}</dt>
          <dd>
            {look.agents.map((a) => (
              <p key={a.name}>
                <b>{a.name}</b> {a.role} <i>· {t(`app_level_${a.level}`)}</i>
              </p>
            ))}
          </dd>
        </div>
      )}
      {look.attributions.length > 0 && (
        <div>
          <dt>{t('app_kind_attribution')}</dt>
          <dd>
            {look.attributions.map((a) => (
              <p key={a.name}>
                <b>{a.name}</b> {a.auto ? t('by_itself') : (a.holder ?? t('you'))}{' '}
                {a.paused && <i>· {t('app_paused')}</i>}
              </p>
            ))}
          </dd>
        </div>
      )}
      {own.length > 0 && (
        <div>
          <dt>{t('app_kind_model')}</dt>
          <dd>
            {own.map((m) => (
              <p key={m.id}>
                <b>{m.name}</b> {m.reused ? <i>{t('app_here')}</i> : m.fields.join(', ')}
              </p>
            ))}
            {children}
          </dd>
        </div>
      )}
      {others.length > 0 && (
        <div>
          <dt>{t('app_leans_on')}</dt>
          <dd>
            {guests ?? <p>{others.map((m) => m.name).join(', ')}</p>}
            <p className="tx">{t('app_leans_on_tip')}</p>
          </dd>
        </div>
      )}
      {look.skills.length > 0 && (
        <div>
          <dt>{t('skills')}</dt>
          <dd>{look.skills.join(', ')}</dd>
        </div>
      )}
      {look.teams.length > 0 && (
        <div>
          <dt>{t('app_kind_team')}</dt>
          <dd>{look.teams.join(', ')}</dd>
        </div>
      )}
    </dl>
  );
}
