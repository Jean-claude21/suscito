// A skill as it was each time, and the way back to one of them.
import { Button, Dialog, FormError, Loading, Part, tell } from '@kete/ui';
import { useState } from 'react';
import { fullDate, t, when } from '../../i18n/index.ts';
import { call, useDo } from '../../shared/api.ts';
import { Bits } from '../../shared/bits.tsx';
import { sentences } from '../../shared/sentences.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { useVersions, type VersionJ, type WholeSkill } from './api.ts';

const SHOWN = 4;

export function Past({
  skill,
  may,
  onBack,
}: {
  skill: WholeSkill;
  may: boolean;
  /** Another one is today's. */
  onBack(): void;
}) {
  const { data } = useVersions(skill.id);
  const { who } = useTeam();
  const [all, showAll] = useState(false);
  const [looked, look] = useState<VersionJ | null>(null);
  if (skill.version < 2) return null;
  if (!data) return <Loading />;
  return (
    <Part level="h3" title={t('versions')} count={data.length}>
      <ul className="vrs">
        {data.slice(0, all ? undefined : SHOWN).map((v, i) => {
          const by = v.actor && who(v.actor.id);
          return (
            <li key={v.version}>
              <Face who={by ?? undefined} size={24} awake />
              <span>
                <b>{t(i ? 'version_was' : 'version_now', { n: v.version })}</b>
                <i>
                  {[
                    v.back ? t('skill_back_to', { n: v.back }) : v.because,
                    !v.because && !v.back && v.version === 1 && t('version_first'),
                    by?.name,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  {' · '}
                  <time dateTime={v.at} title={fullDate(v.at)}>
                    {when(v.at)}
                  </time>
                </i>
              </span>
              {i > 0 && (
                <Button kind="gh" onClick={() => look(v)}>
                  {t('see_difference')}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {!all && data.length > SHOWN && (
        <Button kind="gh" onClick={() => showAll(true)}>
          {t('versions_more', { n: data.length - SHOWN })}
        </Button>
      )}
      {looked && <Beside {...{ skill, may, onBack }} version={looked} onClose={() => look(null)} />}
    </Part>
  );
}

/** One version beside today's, and going back to it. */
function Beside({
  skill,
  may,
  version,
  onBack,
  onClose,
}: {
  skill: WholeSkill;
  may: boolean;
  version: VersionJ;
  onBack(): void;
  onClose(): void;
}) {
  const { version: n } = version;
  const back = useDo<void>(
    (path) =>
      call('POST', `${path}/skills/${skill.id}/restore`, { version: n, expect: skill.version }),
    { then: ['skills', 'work'], quiet: true },
  );
  const moved = (
    [
      ['skill_name', 'name'],
      ['skill_about', 'about'],
      ['skill_text', 'text'],
    ] as const
  ).flatMap(([label, key]) => {
    const bits = sentences(version[key], skill[key]);
    return bits.length ? [{ label, bits }] : [];
  });
  return (
    <Dialog wide title={t('version_and_now', { n })} onClose={onClose}>
      {moved.length ? (
        <>
          <p className="tx">{t('skill_since', { n })}</p>
          <dl className="vals">
            {moved.map(({ label, bits }) => (
              <div key={label}>
                <dt>{t(label)}</dt>
                <dd>
                  <Bits bits={bits} />
                </dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <p>{t('version_same')}</p>
      )}
      {may && moved.length > 0 && <p className="tx">{t('version_back_tip')}</p>}
      <FormError error={back.error} />
      <div className="row">
        {may && moved.length > 0 && (
          <Button
            kind="pri"
            icon="undo"
            busy={back.isPending}
            onClick={() =>
              back.mutate(undefined, {
                onSuccess: () => {
                  tell(t('skill_restored', { n }));
                  onBack();
                },
              })
            }
          >
            {t('version_restore')}
          </Button>
        )}
        <Button kind="gh" onClick={onClose}>
          {t('close')}
        </Button>
      </div>
    </Dialog>
  );
}
