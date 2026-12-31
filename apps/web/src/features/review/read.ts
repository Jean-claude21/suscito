import type { Figures } from '@kete/work';
import { locale } from '@kete/ui';

const said = (n: number, options: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat(locale(), options).format(n);
/** « 1,2 M ». */
export const short = (n: number) =>
  said(n, n < 1000 ? {} : { notation: 'compact', maximumFractionDigits: 1 });
/** The share that did not fail. Never rounded up to all of them. */
export const success = ({ passes, failed }: Pick<Figures, 'passes' | 'failed'>) => {
  if (!passes) return '–';
  const share = Math.floor(((passes - failed) / passes) * 100) / 100;
  return said(share, { style: 'percent' });
};
