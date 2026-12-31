// What is asked of a person, and the trouble only a person can end.
import type { Change } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import type { Holders } from './holders.ts';
import { follow, versionBefore } from './redo.ts';
import { type Run, type RequestKind, type Ask, ASK, json, type Kit } from './model.ts';

export function createRequests({ signal, answersFor, definitionOf }: Kit & Holders) {
  async function ask(
    tx: Scoped,
    input: {
      case: string | null;
      run?: string;
      action?: string;
      change?: string;
      kind: RequestKind;
      person: string;
      /** It is done in their name: nobody answers for them. */
      only?: boolean;
      /** To this very person: whoever stands in for them may not decide of it. */
      direct?: boolean;
      body: Record<string, unknown>;
    },
  ): Promise<Ask> {
    // A trial bothers no one but who launched it.
    const trial = await tx.query<{ id: string }>(
      `select created_by ->> 'id' as id from cases where id = $1 and kind = 'trial'`,
      [input.case],
    );
    const instead =
      trial.rows[0] || input.only || input.direct
        ? undefined
        : await answersFor?.(tx, input.person);
    const person = trial.rows[0]?.id ?? instead ?? input.person;
    const before = await versionBefore(tx, input);
    const body = { ...input.body, ...(before ? { before } : {}) };
    const { rows } = await tx.query<Ask>(
      `insert into requests (space_id, case_id, run_id, action_id, change_id, kind, person, body, stands_for)
       values (kete_space(), $1, $2, $3, $4, $5, $6, $7, $8) returning ${ASK}`,
      [
        input.case,
        input.run ?? null,
        input.action ?? null,
        input.change ?? null,
        input.kind,
        person,
        json(input.only ? { ...body, only: true } : body),
        instead && instead !== input.person ? input.person : null,
      ],
    );
    if (before) await follow(tx, before, rows[0]!.id);
    await signal(tx, { kind: 'request.opened', request: rows[0]! });
    return rows[0]!;
  }
  /** What waits for someone goes to whoever stands in for them. How many it was. */
  async function handOver(tx: Scoped, from: string, to: string): Promise<number> {
    const { rowCount } = await tx.query(
      `update requests r set person = $2, stands_for = nullif(coalesce(stands_for, person), $2)
       where state = 'open' and person = $1 and kind <> 'access' and not coalesce(body ? 'only', false)
         and not exists (select 1 from cases c where c.id = r.case_id and c.kind = 'trial')`,
      [from, to],
    );
    return rowCount ?? 0;
  }
  /** They are back: what is not decided yet is theirs again. */
  async function handBack(tx: Scoped, person: string): Promise<number> {
    const { rowCount } = await tx.query(
      `update requests set person = stands_for, stands_for = null
       where state = 'open' and stands_for = $1`,
      [person],
    );
    return rowCount ?? 0;
  }
  /** What was decided for someone, whoever they may be now, newest first. */
  async function decidedFor(tx: Scoped, person: string, since: Date): Promise<Ask[]> {
    const { rows } = await tx.query<Ask>(
      `select ${ASK} from requests where stands_for = $1 and state = 'answered' and answered_at >= $2
       order by answered_at desc, id limit 100`,
      [person, since],
    );
    return rows;
  }
  /**
   * Decisions that show nowhere else, newest first and below a moment: an accepted change, or a message
   * that left, already says by whom.
   */
  async function settled(
    tx: Scoped,
    given: {
      before?: { at: string; id: string } | undefined;
      limit: number;
      me: string;
      manages: boolean;
    },
  ): Promise<(Ask & { mark: string })[]> {
    const { before, limit, me, manages } = given;
    const { rows } = await tx.query<Ask & { mark: string }>(
      `select ${ASK},
         to_char(answered_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as mark
       from requests where state = 'answered'
         and not (kind in ('action', 'change') and answer ->> 'do' = 'accept')
         and not exists (select 1 from cases c where c.id = requests.case_id and c.kind = 'trial')
         -- That someone lacks an access is between them and who manages.
         and (kind <> 'access' or $4 or body ->> 'who' = $5)
         and ($1::timestamptz is null or (answered_at, id) < ($1::timestamptz, $2::uuid))
       order by answered_at desc, id desc limit $3`,
      [before?.at ?? null, before?.id ?? null, limit, manages, me],
    );
    return rows;
  }
  /** Puts to a person a change someone proposed in their name, outside any matter. */
  const askChange = (tx: Scoped, person: string, change: Change) =>
    ask(tx, {
      case: null,
      change: change.id,
      kind: 'change',
      person,
      body: { title: change.reason, effects: change.effects },
    });
  /** Someone would see what is closed to them: `body` says who, and what. */
  const askAccess = (tx: Scoped, person: string, body: Record<string, unknown>) =>
    ask(tx, { case: null, kind: 'access', person, direct: true, body });
  async function trouble(
    tx: Scoped,
    run: Run,
    problem: string,
    detail?: string,
    more: Record<string, unknown> = {},
  ): Promise<void> {
    await tx.query(
      `update runs set state = 'failed', problem = $2, ended_at = now(), token_hash = null where id = $1`,
      [run.id, problem],
    );
    const definition = run.attribution
      ? await definitionOf(tx, run.attribution, run.attributionVersion!)
      : null;
    const person =
      run.owner ?? (definition?.holder.kind === 'person' ? definition.holder.id : 'nobody');
    await ask(tx, {
      case: run.case,
      run: run.id,
      kind: 'trouble',
      person,
      body: {
        title: definition?.name ?? '',
        problem,
        ...(detail ? { detail: detail.slice(0, 1000) } : {}),
        ...more,
        fields: definition?.result.fields ?? [],
      },
    });
  }
  async function requests(
    tx: Scoped,
    filter: { person?: string; case?: string; state?: Ask['state'] } = {},
  ): Promise<Ask[]> {
    const { rows } = await tx.query<Ask>(
      `select ${ASK} from requests
       where ($1::text is null or person = $1) and ($2::uuid is null or case_id = $2)
         and ($3::text is null or state = $3) order by position desc limit 200`,
      [filter.person ?? null, filter.case ?? null, filter.state ?? null],
    );
    return rows;
  }
  async function request(tx: Scoped, id: string): Promise<Ask> {
    const { rows } = await tx.query<Ask>(`select ${ASK} from requests where id = $1`, [id]);
    if (!rows[0]) throw new KeteError('request_unknown', 404);
    return rows[0];
  }
  async function withdraw(tx: Scoped, where: string, params: unknown[]) {
    // What was written in the base, or learned, is judged on its own: it stays.
    await tx.query(
      `update requests set state = 'withdrawn' where state = 'open' and kind not in ('change', 'lesson', 'access', 'skill', 'trust') and ${where}`,
      params,
    );
    await tx.query(
      `update actions set state = 'withdrawn', ended_at = now()
       where state in ('asked', 'ready') and ${where}`,
      params,
    );
  }

  return {
    ask,
    handOver,
    handBack,
    decidedFor,
    settled,
    askChange,
    askAccess,
    trouble,
    requests,
    request,
    withdraw,
  };
}
export type Requests = ReturnType<typeof createRequests>;
