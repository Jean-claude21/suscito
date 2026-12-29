import { Icon } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useMe } from '../../shared/api.ts';
import { type Key, t } from '../../i18n/index.ts';
import { AgentFace, PersonFace } from '../../shared/face.tsx';
import { PublicFrame } from './frame.tsx';

export function Landing() {
  const { data: me } = useMe();
  const enter = me ? (
    <Link className="btn pri big" to="/start">
      {t('open_suscito')}
    </Link>
  ) : (
    <Link className="btn pri big" to="/sign-up">
      {t('create_account')}
    </Link>
  );
  return (
    <PublicFrame wide>
      <section className="hero">
        <div>
          <h1>
            {t('land_title')
              .split(/(?<=\.) /)
              .map((line) => (
                <span key={line}>{line} </span>
              ))}
          </h1>
          <p>{t('land_lead')}</p>
          {enter}
        </div>
        <Example />
      </section>
      <section className="lsec">
        <h2>{t('land_path')}</h2>
        <ol className="num big">
          {(['land_1', 'land_2', 'land_3', 'land_4'] as const).map((k) => (
            <li key={k}>{t(k)}</li>
          ))}
        </ol>
      </section>
      <section className="lsec">
        <h2>{t('land_hand')}</h2>
        <dl className="hands">
          {([1, 2, 3] as const).map((n) => (
            <div key={n}>
              <dt>{t(`land_hand_${n}`)}</dt>
              <dd>{t(`land_hand_${n}t` as Key)}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="lsec">
        <h2>{t('land_company')}</h2>
        <p className="lead">{t('land_company_t')}</p>
      </section>
      <section className="lsec">
        <h2>{t('land_need')}</h2>
        <ul className="need">
          {(['land_need_1', 'land_need_2', 'land_need_3'] as const).map((k) => (
            <li key={k}>
              <Icon name="check" size={15} />
              {t(k)}
            </li>
          ))}
        </ul>
        <p className="lead">
          {t('land_state')}{' '}
          <a className="lnk" href="https://github.com/Jean-claude21/suscito">
            {t('land_code')}
          </a>
        </p>
        {enter}
      </section>
    </PublicFrame>
  );
}

/** The product as it is, with a made-up request: the loop above, the decision below. */
function Example() {
  const step = (look: number, name: string, wake: string, gives: string, mood: 'work' | 'wait') => (
    <div className="exs">
      <AgentFace look={look} size={34} mood={mood} />
      <div className="pv">
        <span>
          <i>{wake}</i>
          <b>{name}</b>
        </span>
        <span className="ft">{gives}</span>
      </div>
    </div>
  );
  return (
    <figure className="ex">
      {step(0, t('land_ex_read'), t('fact_message'), t('land_ex_read_fact'), 'work')}
      <Icon name="arrow" size={18} />
      {step(1, t('land_ex_write'), t('land_ex_read_fact'), t('land_ex_write_fact'), 'wait')}
      <Icon name="arrow" size={18} />
      <div className="exs">
        <PersonFace name={t('you')} size={34} />
        <div className="dl">
          <div className="dc open">
            <div className="db">
              <b>{t('ask_send', { to: 'claire@exemple.org' })}</b>
              <div className="mail">
                <p>
                  <b>{t('land_ex_subject')}</b>
                </p>
                <p>{t('land_ex_text')}</p>
              </div>
              <div className="row" aria-hidden="true">
                <span className="btn pri">{t('send')}</span>
                <span className="btn">{t('change_this')}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <figcaption>{t('land_example')}</figcaption>
    </figure>
  );
}
