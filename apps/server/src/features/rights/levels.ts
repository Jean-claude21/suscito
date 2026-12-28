// What a rule gives, and which one wins: the most precise, then the one that opens the most.
import { type Access, reachOf } from '@kete/base';
import type { Limit } from '@kete/work';
import { z } from 'zod';
import { ACCESS, type Role } from '../companies/index.ts';

export const Level = z.enum(['none', 'read', 'mine', 'write']);
export type Level = z.infer<typeof Level>;
/** The cases are a page as any other; `*` stands for all those without a rule of their own. */
export const CASES = 'cases';
export const OTHERS = '*';
export const Page = z.union([z.uuid(), z.literal([CASES, OTHERS])]);
export const Subject = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('everyone'), id: z.literal('').default('') }),
  z.object({ kind: z.literal('team'), id: z.uuid() }),
  z.object({ kind: z.literal('one'), id: z.uuid() }),
]);
export type Subject = z.infer<typeof Subject>;
export interface Rule {
  kind: Subject['kind'];
  id: string;
  page: string;
  level: Level;
}
/** Why it is so. `role`: they manage the company. `open`: nobody closed it. */
export interface Because {
  by: Subject['kind'] | 'role' | 'open';
  /** The team, when it is one that gives it. */
  team?: string;
  /** Not said of this page, but of all the others. */
  others?: boolean;
}
export type Given = Because & { level: Level };

/** One person or one agent, with what counts for them. */
export interface Someone {
  id: string;
  /** Undefined for an agent. */
  role?: Role | undefined;
  teams: string[];
}
const ORDER: Level[] = ['none', 'mine', 'read', 'write'];

export function levelOf(rules: Rule[], who: Someone, page: string): Given {
  if (who.role === 'admin') return { level: 'write', by: 'role' };
  const find = (kind: Rule['kind'], id: string, at: string) =>
    rules.find((r) => r.kind === kind && r.id === id && r.page === at)?.level;
  const own = find('one', who.id, page);
  if (own) return { level: own, by: 'one', ...(page === OTHERS && { others: true }) };
  if (page !== OTHERS) {
    const teams = who.teams.flatMap((team) => {
      const level = find('team', team, page);
      return level ? [{ level, team }] : [];
    });
    const best = teams.sort((a, b) => ORDER.indexOf(b.level) - ORDER.indexOf(a.level))[0];
    if (best) return { ...best, by: 'team' };
    const rest = find('one', who.id, OTHERS);
    if (rest) return { level: rest, by: 'one', others: true };
    const all = find('everyone', '', page);
    if (all) return { level: all, by: 'everyone' };
  }
  const rest = find('everyone', '', OTHERS);
  return rest ? { level: rest, by: 'everyone', others: true } : { level: 'write', by: 'open' };
}

const MAY = {
  none: { see: false },
  read: { write: false },
  mine: { own: true },
  write: {},
} satisfies Record<Level, NonNullable<Access['rest']>>;

/** All that someone may do in the base, and with the cases. */
export function limitOf(rules: Rule[], who: Someone): Limit {
  const pages = [...new Set(rules.map((r) => r.page))].filter((p) => p !== OTHERS && p !== CASES);
  const { level: cases } = levelOf(rules, who, CASES);
  return {
    access: {
      ...(who.role ? ACCESS[who.role] : { level: 'manage' }),
      me: who.id,
      models: Object.fromEntries(pages.map((p) => [p, MAY[levelOf(rules, who, p).level]])),
      rest: MAY[levelOf(rules, who, OTHERS).level],
    },
    // Their own are those they are asked something about: they come to them by themselves.
    cases: cases === 'mine' ? 'none' : who.role === 'reader' && cases === 'write' ? 'read' : cases,
  };
}

/** What the database holds a viewer to, beside what the base is told. */
export function reachFor({ access, cases }: Limit): string | null {
  const reach = reachOf(access);
  if (cases !== 'none') return reach;
  return JSON.stringify({ ...(reach && (JSON.parse(reach) as object)), cases });
}
