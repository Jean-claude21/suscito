import { flushSync } from 'react-dom';
import { client } from '../../shared/api.ts';
import { seeAs, type SeenAs } from '../../shared/see-as.ts';

/** Changes whose eyes one looks through, and reads everything again. */
export function lookAs(company: string, next: SeenAs | null) {
  // The screen first: what is not for these eyes must no longer be asked.
  flushSync(() => seeAs(next));
  void client.resetQueries({ predicate: (q) => q.queryKey[0] === company });
}
