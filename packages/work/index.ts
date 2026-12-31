import { join } from 'node:path';
import type { MigrationSource } from '@kete/core';

export {
  AgentDefinition,
  Attribution,
  type FactRef,
  HOUR_CAME,
  RECORD_MOVED,
  type Start,
  type Right,
  rightOf,
  Objective,
  Someone,
  TeamDefinition,
  TeamRole,
} from './domain.ts';
export type { After, Does, From, Holder } from './domain.ts';
export type { Next } from './around.ts';
export {
  type BaseTools,
  createBaseTools,
  type Hand,
  type Joined,
  say,
  schema,
} from './base-tools.ts';
export { type Briefing, BriefingDefinition, type Brought } from './briefings.ts';
export { Hours, isWithin, momentOf, nextTime, Time } from './clock.ts';
export { type Channel, ChannelInput } from './channels.ts';
export type { Found } from './finding.ts';
export { type Mark, SIGNS, type Vote, VoteInput } from './marks.ts';
export { within } from './closed.ts';
export { calledBy, read } from './read.ts';
export { isAloud } from './telling.ts';
export {
  type Because,
  type Given,
  type Question,
  questionOf,
  type Reading,
  type Verdict,
  verdictOf,
} from './sorting.ts';
export type { Called, Route } from './waking.ts';
export type { Named, TalkMember } from './talks.ts';
export { Pointed, type PointedInput } from './pointed.ts';
export { type Project, ProjectDefinition } from './projects.ts';
export {
  type DocumentsOf,
  type ListedSkill,
  type Skill,
  type SkillDocument,
  type SkillHolder,
  SkillInput,
} from './skills.ts';
export type { Team } from './teams.ts';
export {
  ASIDE,
  createTools,
  type Tool,
  type ToolAnswer,
  toolError,
  type ToolExtras,
  type Tools,
} from './tools.ts';
export {
  type Action,
  type Aside,
  type Bounds,
  type ActionKind,
  type Gate,
  type ActionState,
  type Agent,
  type Ask,
  type Case,
  type Fact,
  type HeldAttribution,
  LEASE_MINUTES,
  type Limit,
  type Listed,
  type Message,
  type RankedAgent,
  type RequestKind,
  type Run,
  type Spoken,
  type Summary,
  type RunState,
  type Signal,
  type WorkOptions,
} from './model.ts';
export { ownAccess, type Touched } from './reach.ts';
export type { Correction } from './corrections.ts';
export type { Reliability, SkillChange, SkillRecord } from './learning.ts';
export type { Cap, CapsInput, CapsNow } from './caps.ts';
export type { Opens, Trust } from './trust.ts';
export type { SkillVersion } from './skill-versions.ts';
export type { ChangeTried, Compared } from './change-trials.ts';
export type { Lesson } from './lessons.ts';
export { type Figures, type Period, type Review, Used } from './review.ts';
export type { Tried } from './tried.ts';
export type { Current } from './passes.ts';
export { createWork, type Work } from './work.ts';

export const WORK_MIGRATIONS: MigrationSource = {
  scope: 'work',
  dir: join(import.meta.dirname, 'migrations'),
};
