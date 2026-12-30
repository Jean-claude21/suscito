// What is set in the company is written down here, whatever the feature that sets it.
import type { Actor, Scoped } from '@kete/core';

export type What =
  | 'company'
  | 'agent'
  | 'step'
  | 'team'
  | 'project'
  | 'right'
  | 'member'
  | 'absence'
  | 'app'
  | 'company_model'
  | 'mailbox'
  | 'service'
  | 'skill';
/** Something named in a line, with the name it had that day. */
export interface Named {
  kind: string;
  id: string;
  name: string;
}
export interface Setting {
  id: string;
  at: Date;
  actor: Actor;
  what: What;
  did: string;
  on: string | null;
  name: string;
  detail: Record<string, unknown>;
}

const definition = (table: string) =>
  `select definition ->> 'name' as name from ${table} where id = $1`;
/** Where the name of each thing is. Never an address of the web, nor a key. */
const NAMES: Record<string, string> = {
  agent: definition('agents'),
  team: definition('teams'),
  project: definition('projects'),
  step: `select v.definition ->> 'name' as name from attributions a join attribution_versions v
    on v.attribution_id = a.id and v.version = a.version where a.id = $1`,
  person: 'select name from accounts where id = $1',
  app: 'select name from apps where id = $1',
  mailbox: 'select address as name from mail_boxes where id = $1',
  // What someone connected for themselves alone is nobody's business.
  service: 'select name from connections where id = $1 and shared',
  skill: 'select name from skills where id = $1',
  model: 'select name from models where id = $1',
};
const UUID = /^[0-9a-f-]{36}$/i;

/** The name of something here, when it has one. `kind` may say several places to look in. */
export async function nameOf(tx: Scoped, kind: string, id: unknown): Promise<Named | null> {
  if (typeof id !== 'string' || !UUID.test(id)) return null;
  for (const one of kind.split('|')) {
    const { rows } = await tx.query<{ name: string }>(NAMES[one]!, [id]);
    if (rows[0]) return { kind: one, id, name: rows[0].name };
  }
  return null;
}

export async function note(
  tx: Scoped,
  actor: Actor,
  { what, did, on = null, name, detail = {} }: Partial<Setting> & Pick<Setting, 'what' | 'did'>,
): Promise<void> {
  await tx.query(
    `insert into journal (space_id, actor, what, did, on_id, name, detail)
     values (kete_space(), $1, $2, $3, $4, $5, $6)`,
    [JSON.stringify(actor), what, did, on, (name ?? '').slice(0, 300), JSON.stringify(detail)],
  );
}
