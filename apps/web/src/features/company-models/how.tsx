// How it works, read in a minute: what an agent does, what one does oneself, and what comes of a correction.
import { Icon, type IconName, PageHead } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { type Key, t } from '../../i18n/index.ts';
import { useCompany } from '../../shared/api.ts';

const STEPS = ['prepares', 'corrects', 'proposes', 'accepts', 'stops'] as const;
const WORDS: [IconName, Key, Key][] = [
  ['box', 'how_app', 'how_app_is'],
  ['spark', 'how_agent', 'how_agent_is'],
  ['brain', 'how_skill', 'how_skill_is'],
  ['flag', 'how_goal', 'how_goal_is'],
];

export function How() {
  const { id: company } = useCompany();
  return (
    <>
      <PageHead title={t('how_suscito')} />
      <div className="sc">
        <div className="col how1">
          <h2 className="hi">{t('how_promise')}</h2>
          <p className="lead">{t('how_lead')}</p>
          <ol>
            {STEPS.map((s, i) => (
              <li key={s}>
                <span className="kd">{i + 1}</span>
                <span>
                  <b>{t(`how_${s}`)}</b>
                  <p>{t(`how_${s}_tip`)}</p>
                </span>
              </li>
            ))}
          </ol>
          <h2>{t('how_yours')}</h2>
          <p>{t('how_yours_tip')}</p>
          <h2>{t('how_needs')}</h2>
          <p>{t('how_needs_tip')}</p>
          <p>
            <Link className="btn" to="/c/$company/connections" params={{ company }}>
              {t('nav_connections')}
            </Link>
          </p>
          <h2>{t('how_words')}</h2>
          <dl>
            {WORDS.map(([icon, word, is]) => (
              <div key={word}>
                <dt>
                  <Icon name={icon} size={16} /> {t(word)}
                </dt>
                <dd>{t(is)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </>
  );
}
