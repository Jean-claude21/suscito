// Which shape a company has: one line each, then a few questions.
import { Icon, isIcon, Loading, PageHead, Problem } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { NotYours } from '../setup/index.ts';
import { useCompanyModels } from './data.ts';

export function CompanyModels() {
  const { mayManage } = useCompany();
  return mayManage ? <Shapes /> : <NotYours title={t('company_models')} />;
}

function Shapes() {
  const { id: company } = useCompany();
  const { data, error, refetch } = useCompanyModels();
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!data) return <Loading />;
  return (
    <>
      <PageHead title={t('company_models')} />
      <div className="sc">
        <div className="col w">
          <h2 className="hi">{t('which_shape')}</h2>
          <p className="lead">{t('which_shape_tip')}</p>
          <div className="lines1 mdl">
            {data.map((m) => (
              <Link
                key={m.key}
                className="ln1"
                to="/c/$company/models/$model"
                params={{ company, model: m.key }}
              >
                <Icon name={isIcon(m.icon) ? m.icon : 'box'} />
                <span>
                  <b>{m.name}</b>
                  <i>{m.about}</i>
                </span>
                <Icon name="right" size={14} />
              </Link>
            ))}
          </div>
          <p className="tx">
            {t('no_shape_near')}{' '}
            <Link className="lnk" to="/c/$company/apps/new" params={{ company }}>
              {t('say_one_app')}
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}
