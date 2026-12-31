// How a run ends: the agent stopped, or its machine went silent.
import type { Actor, Scoped } from '@kete/core';
import { looked } from './briefings.ts';
import type { Calls } from './calls.ts';
import type { CapsKept } from './caps.ts';
import type { Matters } from './matters.ts';
import { type Kit, PASSES, type Run, RUN } from './model.ts';
import type { Requests } from './requests.ts';
import { keepPass, type Used } from './review.ts';
import type { Words } from './words.ts';

/** How a program says that it was made to stop. */
const STOPPED = 'stopped';

export function createEnding({
  signal,
  runById,
  lockCase,
  moved,
  say,
  toPeople,
  trouble,
  endCall,
  weighCaps,
}: Kit & Matters & Words & Requests & Calls & CapsKept) {
  /** The agent stopped. Whatever it said is kept; without its result, it is tried again. */
  async function finish(
    tx: Scoped,
    id: string,
    end: {
      how: 'done' | 'limit' | 'error';
      said?: string;
      until?: Date;
      problem?: string;
      program?: string;
      used?: Used;
    },
  ): Promise<void> {
    const first = await runById(tx, id);
    const held = await lockCase(tx, first.case);
    const run = await runById(tx, id);
    const by: Actor = { kind: 'agent', id: run.agent! };
    // Still running at the end, an attribution gave nothing.
    const empty = run.state === 'running' && !!run.attribution && end.how === 'done';
    // Someone spoke to it, and it left without a word.
    const mute =
      run.state === 'running' && end.how === 'done' && (await saidNothing(tx, held, run, end.said));
    const nothing = empty || mute;
    await keepPass(tx, run, {
      how: end.how === 'limit' ? 'limit' : end.how === 'error' || nothing ? 'failed' : 'done',
      problem: empty ? 'no_result' : mute ? 'no_answer' : 'agent_error',
      program: end.program,
      used: end.used,
    });
    await weighCaps(tx, run.agent!);
    // Stopped by a person: what it had written stays. A program that did not hear it went on for nothing.
    const cut = !!run.stopped && end.problem === STOPPED;
    // Called to learn, it speaks to nobody: what it proposes is a request.
    if (
      end.said?.trim() &&
      !run.learns &&
      (cut || (run.state !== 'dropped' && run.state !== 'skipped'))
    )
      await say(tx, { case: run.case, actor: by, text: end.said, run: id, cut });
    const over = run.state === 'running' && !run.attribution && end.how === 'done';
    const spoke = over && (run.briefing ? await looked(tx, run) : !!run.back && !!end.said);
    if (spoke) {
      const what = run.watching ? 'alert' : run.briefing ? 'briefing' : 'reminder';
      await signal(tx, { kind: 'came_back', case: run.case, with: what });
    } else if (over && !run.learns && held.kind === 'talk' && end.said?.trim())
      await toPeople(tx, held, { actor: by, text: end.said, thread: run.thread });
    if (run.state !== 'running') return;
    if (end.how === 'limit') {
      const until = end.until ?? new Date(Date.now() + 60 * 60_000);
      await tx.query(
        `update runs set state = 'ready', attempts = greatest(attempts - 1, 0), not_before = $2,
           problem = 'limit', token_hash = null, lease_until = null where id = $1`,
        [id, until],
      );
      await signal(tx, { kind: 'run.limited', case: run.case, owner: run.owner!, until });
    } else if (mute) await failed(tx, run, 'no_answer');
    else if (end.how === 'done' && !run.attribution)
      await tx.query(
        `update runs set state = 'done', ended_at = now(), token_hash = null where id = $1`,
        [id],
      );
    else await failed(tx, run, end.how === 'done' ? 'no_result' : 'agent_error', end.problem);
    await moved(tx, run.case);
  }
  /** It was to answer, and shows nothing for it: no word, nothing asked, done, shown or put off. */
  async function saidNothing(tx: Scoped, held: { kind: string }, run: Run, said = '') {
    if (held.kind !== 'talk' || !run.must || run.attribution || run.briefing || run.back)
      return false;
    if (said.trim()) return false;
    const { rowCount } = await tx.query(
      `select 1 from messages where run_id = $1
       union all select 1 from requests where run_id = $1
       union all select 1 from actions where run_id = $1
       union all select 1 from runs o join runs r on r.id = $1
         where o.case_id = r.case_id and o.agent_id = r.agent_id and o.back is not null
           and o.created_at >= r.started_at
       union all select 1 from marks k join messages m on m.id = k.message_id
         join runs r on r.id = $1 and r.case_id = m.case_id and r.agent_id::text = k.id
       limit 1`,
      [run.id],
    );
    return !rowCount;
  }
  async function failed(tx: Scoped, run: Run, problem: string, detail?: string) {
    // Nobody waits for what it might have learned.
    if (run.attempts >= PASSES && run.learns)
      return void (await tx.query(
        `update runs set state = 'dropped', problem = $2, ended_at = now(), token_hash = null where id = $1`,
        [run.id, problem],
      ));
    if (run.attempts >= PASSES) return trouble(tx, run, problem, detail);
    await tx.query(
      `update runs set state = 'ready', problem = $2, token_hash = null, lease_until = null,
         not_before = now() + make_interval(secs => 20 * attempts) where id = $1`,
      [run.id, problem],
    );
  }
  /** Takes a run back from a machine that went silent. */
  async function lose(tx: Scoped, id: string): Promise<void> {
    const first = await runById(tx, id);
    await lockCase(tx, first.case);
    const { rows } = await tx.query<Run>(
      `select ${RUN} from runs where id = $1 and state = 'running' and lease_until <= now()`,
      [id],
    );
    if (!rows[0]) return;
    if (rows[0].call) return endCall(tx, id, { problem: 'lost' });
    await keepPass(tx, rows[0], { how: 'failed', problem: 'machine_silent' });
    await weighCaps(tx, rows[0].agent!);
    await failed(tx, rows[0], 'machine_silent');
    await moved(tx, first.case);
  }

  return { finish, lose };
}
