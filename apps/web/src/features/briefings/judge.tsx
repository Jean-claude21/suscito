import { call, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';

/** What one thought of what an agent brought by itself: it reads it before the next time. */
export function Judge({
  talk,
  message,
  useful,
}: {
  talk: string;
  message: string;
  useful: boolean | null;
}) {
  const judge = useDo<boolean | null>(
    (path, given) => call('POST', `${path}/cases/${talk}/judge`, { message, useful: given }),
    { then: ['case', 'briefings'] },
  );
  const shown = judge.isPending ? judge.variables : useful;
  return (
    <div className="jdg" role="group" aria-label={t('was_it_useful')}>
      {([true, false] as const).map((one) => (
        <button
          key={String(one)}
          type="button"
          aria-pressed={shown === one}
          onClick={() => judge.mutate(shown === one ? null : one)}
        >
          {t(one ? 'useful' : 'not_useful')}
        </button>
      ))}
    </div>
  );
}
