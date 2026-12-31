import type { Scoped } from '@kete/core';

/**
 * Puts back in order what time or a stop left hanging, in every space (system scope). Returns when
 * to come back, or null when nothing is due: the application sets one timer, nothing polls.
 */
export async function tidy(
  tx: Scoped,
  { starting = false } = {},
): Promise<{
  lost: { space: string; run: string }[];
  unsure: { space: string; action: string }[];
  /** Messages the last stop left without anyone to answer them. */
  unread: { space: string; message: string }[];
  ready: string[];
  /** Steps whose moment came. */
  waited: { space: string; run: string }[];
  /** Attributions whose hour came. */
  rings: { space: string; attribution: string }[];
  /** Briefings whose hour came. */
  briefings: { space: string; briefing: string }[];
  /** Those where something moved since. */
  watches: { space: string; briefing: string }[];
  next: Date | null;
}> {
  const lost = await tx.query<{ space: string; run: string }>(
    `select space_id as space, id as run from runs where state = 'running' and lease_until <= now()`,
  );
  const unsure = starting
    ? await tx.query<{ space: string; action: string }>(
        `select space_id as space, id as action from actions where state = 'doing'`,
      )
    : { rows: [] };
  // Whoever reads them answers within seconds: later, something stopped on the way.
  const unread = await tx.query<{ space: string; message: string }>(
    `select space_id as space, id as message from messages
     where route ->> 'state' = 'reading' and ($1 or at < now() - interval '1 minute')`,
    [starting],
  );
  const ready = await tx.query<{ owner: string }>(
    `select distinct owner from runs where state = 'ready' and owner is not null
       and (not_before is null or not_before <= now())
       and (agent_id is null or not kete_capped(space_id, agent_id))`,
  );
  const waited = await tx.query<{ space: string; run: string }>(
    `select space_id as space, id as run from runs where state = 'waiting' and not_before <= now()
     order by not_before limit 500`,
  );
  const rings = await tx.query<{ space: string; attribution: string }>(
    'select space_id as space, attribution_id as attribution from alarms where at <= now()',
  );
  const briefings = await tx.query<{ space: string; briefing: string }>(
    'select space_id as space, id as briefing from briefings where at <= now()',
  );
  const watches = await tx.query<{ space: string; briefing: string }>(
    'select space_id as space, id as briefing from briefings where watch_at <= now()',
  );
  const next = await tx.query<{ at: Date | null }>(
    `select least(
       (select min(lease_until) from runs where state = 'running' and lease_until > now()),
       (select min(not_before) from runs where state = 'ready' and not_before > now()),
       (select min(not_before) from runs where state = 'waiting' and not_before > now()),
       -- What was held goes on when the month begins.
       (select min(kete_month(zone, 1)) from caps),
       (select min(at) from alarms where at > now()),
       (select min(at) from briefings where at > now()),
       (select min(watch_at) from briefings where watch_at > now())) as at`,
  );
  return {
    lost: lost.rows,
    unsure: unsure.rows,
    unread: unread.rows,
    ready: ready.rows.map((r) => r.owner),
    waited: waited.rows,
    rings: rings.rows,
    briefings: briefings.rows,
    watches: watches.rows,
    next: next.rows[0]!.at,
  };
}
