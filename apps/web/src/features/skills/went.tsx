// How the works that followed a skill went: only those a person looked at say something.
import { Icon } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { t } from '../../i18n/index.ts';
import { useCompany } from '../../shared/api.ts';
import type { WentJ, WholeSkill } from './api.ts';

function said(version: number, { now, all }: WentJ): string {
  if (now.seen) return t('went_now', { version, n: now.corrected, of: now.seen });
  if (now.works) return t('went_unseen', { version, n: now.works });
  return all.seen ? t('went_fresh', { version }) : '';
}

export function Went({ skill }: { skill: WholeSkill }) {
  const { id: company } = useCompany();
  const { went, version, waits } = skill;
  const last = went?.last ?? [];
  const older = !!went && went.all.seen > went.now.seen;
  return (
    <>
      {waits && (
        <p className="note sk-waits">
          <Icon name="spark" size={14} />
          <span>{t('skill_waits')}</span>
          <Link
            className="lnk"
            to="/c/$company/requests/$request"
            params={{ company, request: waits }}
          >
            {t('skill_waits_see')}
          </Link>
        </p>
      )}
      <div className="sk-went">
        <p>{went ? said(version, went) || t('went_never') : t('went_never')}</p>
        {last.length > 1 && (
          <span className="sk-marks" aria-hidden>
            {last.map((one, i) => (
              <i key={i} className={one.corrected ? 'no' : ''} />
            ))}
          </span>
        )}
        {older && (
          <p className="tx">{t('went_all', { n: went.all.corrected, of: went.all.seen })}</p>
        )}
      </div>
    </>
  );
}
