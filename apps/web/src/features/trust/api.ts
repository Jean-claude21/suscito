import type { Opens, Trust } from '@kete/work';
import { type AskJ, call, type Json, useDo, useRead } from '../../shared/api.ts';

/** Works looked at before it is proposed. */
export const ENOUGH = 10;
export type TrustJ = Json<Trust>;
export interface TrustBody {
  attribution: string;
  /** Of the work, then of the agent. */
  title: string;
  name: string;
  opens: Opens[];
  seen: number;
  corrected: number;
}
export const about = (ask: AskJ) => ask.body as unknown as TrustBody;

export const useTrust = (attribution: string) =>
  useRead<{ trust: TrustJ | null; waits: string | null }>(
    ['trust', attribution],
    `/attributions/${attribution}/trust`,
  );
export const useAskAgain = (attribution: string) =>
  useDo<void>((path) => call('DELETE', `${path}/attributions/${attribution}/trust`), {
    then: ['trust', 'history'],
  });
