import type { Right } from '@kete/work';
import { t } from '../i18n/index.ts';
import { actionName, useTeam } from '../team.tsx';
import { Icon } from '../ui/icons.tsx';
import { Seg } from '../ui/kit.tsx';

/** What may leave the company, action by action. Without a rule, a person is asked. */
export function RightsList({
  value,
  inherited,
  onChange,
}: {
  value: Record<string, Right>;
  inherited?: Record<string, Right>;
  onChange(next: Record<string, Right>): void;
}) {
  const { work } = useTeam();
  return (
    <div className="rgs">
      {work!.actions.map((a) => {
        const now = value[a.name] ?? inherited?.[a.name] ?? 'ask';
        return (
          <div key={a.name} className="rg">
            <Icon name="send" size={16} />
            <span>
              <b>{actionName(a.name)}</b>
              <i>{t(`right_${now}_tip`)}</i>
            </span>
            <Seg
              small
              name={actionName(a.name)}
              value={now}
              onChange={(right) => onChange({ ...value, [a.name]: right })}
              options={[
                ['alone', t('right_alone')],
                ['ask', t('right_ask')],
                ['never', t('right_never')],
              ]}
            />
          </div>
        );
      })}
    </div>
  );
}
