import { KeteError, type Scoped } from '@kete/core';
import type { Work } from '@kete/work';
import { allowed, type Asked } from '../../platform/http.ts';

type Known = Pick<Work, 'teams' | 'agents' | 'skill'>;
const no = () => new KeteError('not_allowed', 403);

const led = async (c: Asked, tx: Scoped, work: Known) =>
  (await work.teams(tx)).filter((t) => t.definition.lead === c.get('account').id);

/** Who leads a team gives it what it must know. */
export async function mayGive(c: Asked, tx: Scoped, work: Known, team?: string): Promise<void> {
  if (allowed(c, 'manage')) return;
  const mine = allowed(c, 'work') ? await led(c, tx, work) : [];
  if (!(team ? mine.some((t) => t.id === team) : mine.length)) throw no();
}

/** Who leads corrects what only their teams follow: what others follow too is for who manages. */
export async function mayShapeSkill(c: Asked, tx: Scoped, work: Known, id: string): Promise<void> {
  const { everyone } = await work.skill(tx, id);
  if (allowed(c, 'manage')) return;
  const mine = allowed(c, 'work') ? await led(c, tx, work) : [];
  const has = (h: { definition: { skills: string[] } }) => h.definition.skills.includes(id);
  const holders = (await work.teams(tx)).filter(has);
  const others =
    everyone ||
    (await work.agents(tx)).some(has) ||
    holders.some((t) => !mine.some((m) => m.id === t.id));
  if (others || !holders.length) throw no();
}
