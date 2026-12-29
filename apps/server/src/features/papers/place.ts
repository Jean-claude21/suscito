import type { Scoped } from '@kete/core';

/** Where the file of a document that left is kept: seen by nobody who does not ask for it by its line. */
export const JOINED_PAPER = 'paper';
/** What the database asks before it shows one. */
export const PAPER_SEEN = `p.on_id = current_setting('kete.paper', true)`;
/** Opens this one, for the time of this reading: whoever calls has checked that they may see it. */
export const openPaper = (tx: Scoped, id: string) =>
  tx.query(`select set_config('kete.paper', $1, true)`, [id]);
