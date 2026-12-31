// The settings that are followed. One list: an address that is not in it leaves no line.
import { afterCommit, inSpace } from '@kete/core';
import type { MiddlewareHandler } from 'hono';
import { type Env, json, me, type Services } from '../../platform/http.ts';
import { nameOf, note, type What } from './journal.ts';

type Body = Record<string, unknown>;
type Parts = Record<string, string | undefined>;
interface Watched {
  method: string;
  /** From the company on. `id`: on what; `to`: for whom. */
  path: RegExp;
  what: What;
  did: string | ((body: Body) => string);
  /** What sort of thing the name is looked for in. Without it, the same as `what`. */
  named?: string;
  /** What the line also says: `[kind, id]` is told by its name. */
  detail?: (body: Body, parts: Parts) => Record<string, [string, unknown] | string | null>;
}
const ID = '(?<id>[0-9a-f-]{36})';
const at = (path: string) =>
  new RegExp(`^${path.replace(':id', ID).replace(':to', '(?<to>[^/]+)')}$`);
const saved = (body: Body) => (body.id ? 'changed' : 'made');
const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 80) : null);
/** `agent:…`, `team:…`, or `everyone`. */
const holder = (_: Body, { to = '' }: Parts): Record<string, [string, unknown] | string> => {
  const [kind, id] = decodeURIComponent(to).split(':');
  return kind === 'agent' || kind === 'team' ? { to: [kind, id] } : { everyone: 'yes' };
};
const whose = ({ who }: Body) => (who ?? {}) as { kind?: string; id?: string };

const WATCHED: Watched[] = [
  { method: 'POST', path: at('agents'), what: 'agent', did: saved },
  { method: 'DELETE', path: at('agents/:id'), what: 'agent', did: 'removed' },
  { method: 'POST', path: at('attributions'), what: 'step', did: saved },
  { method: 'DELETE', path: at('attributions/:id'), what: 'step', did: 'removed' },
  { method: 'POST', path: at('teams'), what: 'team', did: saved },
  { method: 'DELETE', path: at('teams/:id'), what: 'team', did: 'removed' },
  { method: 'POST', path: at('projects'), what: 'project', did: saved },
  { method: 'DELETE', path: at('projects/:id'), what: 'project', did: 'removed' },
  {
    method: 'PUT',
    path: at('rights'),
    what: 'right',
    did: ({ level }) => (level === null ? 'removed' : 'set'),
    detail: (body) => ({
      ...(whose(body).kind === 'everyone'
        ? { everyone: 'yes' }
        : { to: ['person|agent|team', whose(body).id] }),
      page: body.page === 'cases' || body.page === '*' ? text(body.page) : ['model', body.page],
      level: text(body.level),
    }),
  },
  { method: 'POST', path: at('members'), what: 'member', did: 'invited' },
  {
    method: 'POST',
    path: at('members/:id'),
    what: 'member',
    named: 'person',
    did: 'role',
    detail: ({ role }) => ({ role: text(role) }),
  },
  { method: 'DELETE', path: at('members/:id'), what: 'member', named: 'person', did: 'removed' },
  {
    method: 'PUT',
    path: at('members/:id/absence'),
    what: 'absence',
    named: 'person',
    did: 'set',
    detail: ({ standIn, from, until }) => ({
      to: ['person', standIn],
      from: text(from),
      until: text(until),
    }),
  },
  {
    method: 'DELETE',
    path: at('members/:id/absence'),
    what: 'absence',
    named: 'person',
    did: 'back',
  },
  { method: 'POST', path: at('apps'), what: 'app', did: 'made' },
  { method: 'POST', path: at('apps/:id/change'), what: 'app', did: 'changed' },
  { method: 'DELETE', path: at('apps/:id'), what: 'app', did: 'removed' },
  { method: 'POST', path: at('mail/:id/begin'), what: 'mailbox', did: 'made' },
  { method: 'PUT', path: at('mail/:id'), what: 'mailbox', did: 'changed' },
  { method: 'DELETE', path: at('mail/:id'), what: 'mailbox', did: 'removed' },
  { method: 'POST', path: at('tools'), what: 'service', did: 'made' },
  { method: 'PATCH', path: at('tools/:id'), what: 'service', did: 'changed' },
  { method: 'DELETE', path: at('tools/:id'), what: 'service', did: 'removed' },
  { method: 'PUT', path: at('tools/:id/on/:to'), what: 'service', did: 'given', detail: holder },
  { method: 'DELETE', path: at('tools/:id/on/:to'), what: 'service', did: 'taken', detail: holder },
  {
    method: 'PUT',
    path: at('tools/:id/modes/:to'),
    what: 'service',
    did: 'changed',
    detail: (_, { to }) => ({ to: ['agent', to] }),
  },
  { method: 'PUT', path: at('caps'), what: 'company', did: 'caps' },
  { method: 'DELETE', path: at('attributions/:id/trust'), what: 'step', did: 'asks' },
  { method: 'POST', path: at('skills'), what: 'skill', did: saved },
  { method: 'POST', path: at('skills/:id/restore'), what: 'skill', did: 'back' },
  { method: 'DELETE', path: at('skills/:id'), what: 'skill', did: 'removed' },
  { method: 'PUT', path: at('skills/:id/on/:to'), what: 'skill', did: 'given', detail: holder },
  { method: 'DELETE', path: at('skills/:id/on/:to'), what: 'skill', did: 'taken', detail: holder },
];

/** Writes a line once it is done, with the names as they are, or as they were if it is gone. */
export const watching =
  ({ db, hub, log }: Pick<Services, 'db' | 'hub' | 'log'>): MiddlewareHandler<Env> =>
  async (c, next) => {
    const path = c.req.path.split('/').slice(4).join('/');
    const rule = WATCHED.find((w) => w.method === c.req.method && w.path.test(path));
    if (!rule) return next();
    const parts: Parts = rule.path.exec(path)!.groups ?? {};
    const named = rule.named ?? rule.what;
    const space = c.get('company');
    // Read once by hono, then given again to whoever answers.
    const body = await json(c);
    const known = parts.id ?? (typeof body.id === 'string' ? body.id : undefined);
    const before =
      known && named !== 'right'
        ? await inSpace(db, space, (tx) => nameOf(tx, named, known))
        : null;
    await next();
    if (c.res.status >= 400) return;
    try {
      const said = c.res.headers.get('content-type')?.includes('json')
        ? ((await c.res.clone().json()) as Body | null)
        : null;
      const on = known ?? (typeof said?.id === 'string' ? said.id : null);
      await inSpace(db, space, async (tx) => {
        const now = on && named !== 'right' ? await nameOf(tx, named, on) : null;
        const name = (now ?? before)?.name;
        // It has no name for the others: it belongs to someone alone.
        if (on && !name) return;
        const detail: Body = {};
        for (const [key, value] of Object.entries(rule.detail?.(body, parts) ?? {}))
          if (value !== null)
            detail[key] = Array.isArray(value) ? await nameOf(tx, ...value) : value;
        const did = typeof rule.did === 'string' ? rule.did : rule.did(body);
        afterCommit(tx, () => hub.tell(`company:${space}`, 'history'));
        await note(tx, me(c), { what: rule.what, did, on, ...(name && { name }), detail });
      });
    } catch (error) {
      // What was asked is done: a line that is missing never undoes it.
      log('journal failed', error);
    }
  };
