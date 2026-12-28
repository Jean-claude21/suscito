import { type Database, inSpace } from '@kete/core';
import { questionOf, type Verdict, verdictOf, type Work } from '@kete/work';
import type { Reader } from '../../platform/reader.ts';

/** Has a message that names no one read, away from any transaction, and calls whoever it is for. */
export function createSorting({
  db,
  work,
  reader,
  log,
}: {
  db: Database;
  work: Pick<Work, 'reading' | 'route'>;
  reader: Reader | undefined;
  log(message: string, error?: unknown): void;
}) {
  return async (space: string, message: string): Promise<void> => {
    const reading = reader && (await inSpace(db, space, (tx) => work.reading(tx, message)));
    let verdict: Verdict | null = null;
    if (reading)
      try {
        verdict = verdictOf(reading, await reader.read(questionOf(reading)));
      } catch (error) {
        log('a message was not sorted', error);
      }
    await inSpace(db, space, (tx) => work.route(tx, message, verdict));
  };
}
