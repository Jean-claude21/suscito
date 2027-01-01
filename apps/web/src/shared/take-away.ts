import { useDo } from './api.ts';

/**
 * Takes away the very thing a page shows, then leaves it. The page may go as soon as the lists are
 * read again, and its own orders with it: one leaves as soon as it is done, and all the same.
 */
export function useTakeAway(
  job: (path: string) => Promise<unknown>,
  then: string[],
  leave: () => unknown,
) {
  const gone = useDo<void>(job, { then, soon: true });
  return () => void gone.mutateAsync().then(leave, () => {});
}
