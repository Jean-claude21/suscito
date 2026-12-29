import type { Field } from '@kete/base';
import type { ModelJ } from '../../shared/api.ts';

/** The fields one still sees: those put away keep their values and leave the screens. */
export const live = (m: ModelJ) => m.fields.filter((f) => !f.archived) as Field[];
