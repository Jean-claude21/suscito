// What one believes will help, written before it is tried, and what is concluded from it.
import type { Actor } from '@kete/core';
import { z } from 'zod';
import { Count, type Place } from './goal.ts';

const Text = z.string().trim().min(1).max(300);
const Figure = z.number().finite();

export const BetDefinition = z.object({
  /** What one believes. */
  text: Text,
  /** What one does about it. */
  act: z.string().trim().min(1).max(1000),
  /** Who does it. */
  who: z.object({ kind: z.enum(['person', 'agent']), id: z.string().min(1).max(80) }),
  /** How one will know, in words. */
  what: Text,
  side: z.enum(['least', 'most']).default('least'),
  need: Figure,
  unit: z.string().trim().max(40).default(''),
  /** Null: a person writes both figures, before and since. */
  count: Count.nullable().default(null),
  /** When a person writes them: where one starts from. */
  from: z
    .object({ value: Figure, cases: z.number().int().min(0) })
    .nullable()
    .default(null),
  /** What is to be done, and how many times. */
  did: z
    .object({ text: Text, target: z.number().int().min(1) })
    .nullable()
    .default(null),
  review: z.iso.date(),
});
export type BetDefinition = z.infer<typeof BetDefinition>;

/** What an agent saw, and the record it saw it in. */
export const Seen = z.object({
  text: Text,
  record: z.uuid().nullable().default(null),
});
export type Seen = z.infer<typeof Seen>;

/** What was measured, and out of how many cases. */
export interface Reading {
  value: number | null;
  cases: number;
}
export const VERDICTS = ['yes', 'no', 'early', 'cant'] as const;
export type Verdict = (typeof VERDICTS)[number];
export const DECISIONS = ['keep', 'change', 'stop'] as const;
export type Decision = (typeof DECISIONS)[number];
export interface Closed {
  verdict: Verdict;
  decision: Decision;
  lesson: string;
  by: string;
  on: string;
  since: Reading;
  /** Where the goal stood that day, and whether its limit was passed. */
  goal: { now: number | null; target: number; unit: string; broken: boolean };
}
/** The day of the verdict put off, by whom and why. */
export interface PutOff {
  from: string;
  to: string;
  by: string;
  on: string;
  why: string;
}
export type BetState = 'asked' | 'running' | 'done' | 'refused';
export interface Bet {
  id: string;
  /** Null: the goal is gone, what was learned stays. */
  goal: string | null;
  goalText: string;
  place: Place;
  state: BetState;
  definition: BetDefinition;
  by: Actor;
  seen: Seen[];
  before: Reading | null;
  /** The figures a person writes. */
  hands: { did?: number; since?: Reading };
  started: string | null;
  put: PutOff[];
  closed: Closed | null;
  /** The one it takes up again. */
  follows: string | null;
}

/** Under this many cases, chance alone explains it. */
export const ENOUGH_CASES = 8;

export interface Judged {
  few: boolean;
  met: boolean;
  better: boolean;
  proposed: Verdict;
  /** Those that may be said of these figures. */
  allowed: Verdict[];
}
/** Enough cases, as much as was asked, and better than before: three things, never one. */
export function judge(
  { need, side, review }: Pick<BetDefinition, 'need' | 'side' | 'review'>,
  before: Reading | null,
  since: Reading | null,
  today: string,
): Judged {
  const now = since?.value ?? null;
  const few = now === null || since!.cases < ENOUGH_CASES;
  const least = side === 'least';
  const met = now !== null && (least ? now >= need : now <= need);
  const was = before?.value ?? null;
  const better = now !== null && (was === null || (least ? now > was : now < was));
  const worked = met && better;
  return {
    few,
    met,
    better,
    proposed: few ? (today < review ? 'early' : 'cant') : worked ? 'yes' : 'no',
    allowed: [...(few ? [] : [worked ? ('yes' as const) : ('no' as const)]), 'early', 'cant'],
  };
}
