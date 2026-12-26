import { has, t } from '../i18n/index.ts';
import { actionName } from './team.tsx';

/** What a tool does, for the person who watches. */
export function stepText(tool: string): string {
  const key = `step_${tool}`;
  if (has(key)) return t(key);
  return tool.startsWith('act_') ? actionName(tool.slice(4)) : t('step_other');
}
