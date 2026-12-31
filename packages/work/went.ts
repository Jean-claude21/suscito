// What became of the work of an agent, in the eyes of people. `r`: the run.
const decided = (what: string) => `exists (select 1 from requests q where q.run_id = r.id
  and q.state = 'answered' and q.kind in ('action', 'result', 'change')
  and q.answer ->> 'do' in (${what}))`;
/** A person changed something of it, or did not want it. */
export const CORRECTED = `(exists (select 1 from corrections c where c.run_id = r.id)
  or ${decided(`'refuse'`)})`;
/** A person had it before their eyes. Without that, nobody knows whether it was right. */
export const SEEN = `(${CORRECTED} or ${decided(`'accept'`)}
  or exists (select 1 from run_records w where w.run_id = r.id and w.seen_at is not null))`;
