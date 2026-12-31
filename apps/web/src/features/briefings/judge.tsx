import { call, useBriefings, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Hushed } from './set.tsx';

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
  // Said where it was judged: the last alert put an end to them.
  const { data } = useBriefings();
  const ended = data?.find((b) => b.hushed && b.last.some((m) => m.alert && m.id === message));
  const shown = judge.isPending ? judge.variables : useful;
  const buttons = (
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
  if (!ended) return buttons;
  return (
    <div className="jdg-e">
      {buttons}
      <Hushed briefing={ended} />
    </div>
  );
}
