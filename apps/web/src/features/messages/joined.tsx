import { Button, Icon } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { t } from '../../i18n/index.ts';
import { useCompany } from '../../shared/api.ts';
import { useTeam } from '../../shared/team.tsx';
import { type Box, useBoxes, type Via } from './data.ts';

export const ViaLogo = ({ via, size = 20 }: { via: Via; size?: number }) =>
  via === 'other' ? (
    <Icon name="mail" size={size} />
  ) : (
    <img src={`/logos/${via}.svg`} alt="" width={size} height={size} />
  );

/** The addresses already joined, and those one began to join. */
export function Joined() {
  const { id: company } = useCompany();
  const go = useNavigate();
  const { data } = useBoxes();
  if (!data?.offered) return null;
  return (
    <div className="way bxs">
      <h3>{t('your_addresses')}</h3>
      <p className="tx">{t(data.boxes.length ? 'your_addresses_tip' : 'no_address')}</p>
      {data.boxes.length > 0 && (
        <div className="rl">
          {data.boxes.map((box) => (
            <BoxRow key={box.id} box={box} />
          ))}
        </div>
      )}
      <Button
        icon="plus"
        onClick={() => void go({ to: '/c/$company/connections/mail/new', params: { company } })}
      >
        {t('join_address')}
      </Button>
    </div>
  );
}
function BoxRow({ box }: { box: Box }) {
  const { id: company } = useCompany();
  const { who } = useTeam();
  const inside = (
    <>
      <span className="xt">
        <ViaLogo via={box.via} />
      </span>
      <span>
        <b>{box.address}</b>
        <i>
          {box.state !== 'on'
            ? t('box_unfinished')
            : box.reader
              ? t('read_by', { who: who(box.reader)?.name ?? '' })
              : t('read_by_nobody')}
        </i>
      </span>
      <em>{t(box.state === 'on' ? 'set_it' : 'go_on')}</em>
    </>
  );
  return box.state === 'on' ? (
    <Link className="tl" to="/c/$company/connections/mail/$box" params={{ company, box: box.id }}>
      {inside}
    </Link>
  ) : (
    <Link
      className="tl"
      to="/c/$company/connections/mail/new"
      params={{ company }}
      search={{ box: box.id }}
    >
      {inside}
    </Link>
  );
}
