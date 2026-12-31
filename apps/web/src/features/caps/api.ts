import type { CapsInput, CapsNow } from '@kete/work';
import { call, type Json, useDo, useRead } from '../../shared/api.ts';

export type CapsJ = Json<CapsNow>;
export type CapJ = CapsJ['caps'][number];
export const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

export const useCaps = (wanted = true) =>
  useRead<CapsJ>(['caps'], `/caps?${new URLSearchParams({ zone })}`, wanted);
export const useSaveCaps = () =>
  useDo<CapsInput, CapsJ>((path, input) => call('PUT', `${path}/caps`, input), {
    then: ['caps', 'work', 'history'],
    quiet: true,
  });
