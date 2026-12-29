// Who sees what an application brings. Rights are held by its tables: there is nothing else to keep.
import type { Scoped } from '@kete/core';
import type { AppFile } from './shape.ts';

/** A table takes the rules of another. Without another, only those who manage see it. */
export async function copyRights(tx: Scoped, from: string | undefined, to: string) {
  if (!from) return closeTo(tx, [to]);
  await tx.query(
    `insert into rights (space_id, who_kind, who_id, page, level)
     select space_id, who_kind, who_id, $2, level from rights where page = $1
     on conflict do nothing`,
    [from, to],
  );
}

/** Until someone opens them, only those who manage see these tables. */
export async function closeTo(tx: Scoped, models: string[]) {
  await tx.query(
    `insert into rights (space_id, who_kind, who_id, page, level)
     select kete_space(), 'everyone', '', page, 'none' from unnest($1::text[]) p(page)
     on conflict (space_id, who_kind, who_id, page) do update set level = excluded.level`,
    [models],
  );
}

/** What the file says of its own teams and agents, about what it brought. Nothing else is touched. */
export async function bringRights(
  tx: Scoped,
  rights: AppFile['rights'],
  { models, idOf }: { models: string[]; idOf(id: string): string },
) {
  for (const { who, model, level } of rights) {
    if (!models.includes(model)) continue;
    await tx.query(
      `insert into rights (space_id, who_kind, who_id, page, level)
       values (kete_space(), $1, $2, $3, $4)
       on conflict (space_id, who_kind, who_id, page) do update set level = excluded.level`,
      [who.kind === 'team' ? 'team' : 'one', idOf(who.id), model, level],
    );
  }
}

/** The rules of these teams and agents on these models, as a file says them. */
export async function rightsOf(
  tx: Scoped,
  { models, teams, agents }: Record<'models' | 'teams' | 'agents', Set<string>>,
): Promise<AppFile['rights']> {
  const { rows } = await tx.query<{
    kind: 'team' | 'agent';
    id: string;
    model: string;
    level: AppFile['rights'][number]['level'];
  }>(
    `select case who_kind when 'team' then 'team' else 'agent' end as kind, who_id as id,
       page as model, level from rights
     where page = any($1) and ((who_kind = 'team' and who_id = any($2))
       or (who_kind = 'one' and who_id = any($3))) order by 1, 2, 3`,
    [[...models], [...teams], [...agents]],
  );
  return rows.map(({ kind, id, model, level }) => ({ who: { kind, id }, model, level }));
}
