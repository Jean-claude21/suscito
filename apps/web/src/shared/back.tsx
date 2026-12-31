import { Icon } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { t } from '../i18n/index.ts';
import type { useLeft } from './apps.ts';

/** Back to the application one was in, by its name. */
export const BackToApp = ({ left }: { left: NonNullable<ReturnType<typeof useLeft>> }) => (
  <Link className="from1" to={left.to as '/'} search={left.search as never}>
    <Icon name="left" size={13} />
    <span>{t('back_to_named', { name: left.app.name })}</span>
  </Link>
);
