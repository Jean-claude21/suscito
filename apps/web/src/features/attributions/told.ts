// What each result gives, and what a step waits for beyond its waking.
import type { Field } from '@kete/base';
import type { Attribution } from '@kete/work';
import { modelBefore } from '@kete/work/path';
import { t } from '../../i18n/index.ts';
import { useModels } from '../../shared/api.ts';
import { type Team, useTeam } from '../../shared/team.tsx';
import type { Told } from './doing.tsx';
import { afterText, whenText } from './wait.tsx';

const text = (key: string, label: string, long = false) =>
  ({ kind: 'text', key, label, long, format: 'plain', required: false }) as Field;

/** The fields of these results, by their names. */
export function toldOf(team: Team, facts: string[]): Told[] {
  const { attributions = [], actions = [] } = team.work ?? {};
  return facts.map((fact) => ({
    fact,
    name: team.factName(fact),
    fields:
      fact === 'message'
        ? [
            text('from', t('message_from')),
            text('subject', t('message_subject')),
            text('text', t('message_text'), true),
            text('box', t('message_box')),
          ]
        : ((attributions.find((a) => a.definition.result.fact === fact)?.definition.result.fields ??
            actions.find((a) => fact.startsWith(`${a.name}_`))?.fields ??
            []) as Field[]),
  }));
}

/** What a step waits for once it is woken: what the result says, and its moment. */
export function useConditions() {
  const team = useTeam();
  const { data: models = [] } = useModels();
  return (definition: Pick<Attribution, 'wake'>): string[] => {
    const { when = [], after, facts } = definition.wake;
    if (!when.length && !after) return [];
    const only = when.length ? whenText(when, toldOf(team, facts), team.who) : '';
    const source = modelBefore(definition, team.work?.attributions ?? []);
    return [
      ...(only ? [t('if_so', { what: only })] : []),
      ...(after
        ? [
            afterText(
              after,
              models.find((m) => m.id === source),
            ),
          ]
        : []),
    ];
  };
}
