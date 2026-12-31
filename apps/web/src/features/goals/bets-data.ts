import type { Bet, Decision, PastReview, ShownBet, Sign, Verdict } from '@kete/goals';
import type { IconName } from '@kete/ui';
import { type Key, t } from '../../i18n/index.ts';
import { type Json, useRead } from '../../shared/api.ts';
import { whole } from './data.ts';

export type BetJ = Json<ShownBet> & { may: boolean };
export type SignJ = Json<Sign>;
export interface ReviewsJ {
  today: string;
  since: string;
  was: Record<string, number>;
  signs: SignJ[];
  reviews: Json<PastReview>[];
}
export const useBets = () => useRead<{ today: string; bets: BetJ[] }>(['goals', 'bets'], '/bets');
export const useReviews = () => useRead<ReviewsJ>(['goals', 'reviews'], '/reviews');

type Tone = 'ok' | 'wait' | 'bad' | '';
export const VERDICT: Record<Verdict, [Key, IconName, Tone]> = {
  yes: ['bet_yes', 'check', 'ok'],
  no: ['bet_no', 'x', 'bad'],
  early: ['bet_early', 'clock', ''],
  cant: ['bet_cant', 'alert', ''],
};
export const DECISION: Record<Decision, Key> = {
  keep: 'bet_keep',
  change: 'bet_change',
  stop: 'bet_stop',
};
/** Its day has come, and nobody has said yet what it showed. */
export const isDue = (b: BetJ, today: string) =>
  b.state === 'running' && b.definition.review <= today;
export function betState(b: BetJ, today: string) {
  const [word, icon, tone]: [Key, IconName, Tone] = b.closed
    ? VERDICT[b.closed.verdict]
    : b.state === 'asked'
      ? ['bet_asked', 'clock', 'wait']
      : isDue(b, today)
        ? ['bet_due', 'flag', 'wait']
        : ['bet_running', 'play', ''];
  return { word: t(word), icon, tone };
}
/** What makes it a success, said in full. */
export const criterion = ({ side, need, unit, what }: Bet['definition']) =>
  t(side === 'most' ? 'bet_need_most' : 'bet_need_least', { n: whole(need, unit), what });

/** What waits for a decision of whoever looks. */
export const betsWaiting = (data: { today: string; bets: BetJ[] } | undefined) =>
  (data?.bets ?? []).filter((b) => b.may && (b.state === 'asked' || isDue(b, data!.today)));
