import type { Change } from '@kete/base';
import type { Scoped } from '@kete/core';
import { around } from './around.ts';
import { createAside } from './aside.ts';
import { createAnswers } from './answers.ts';
import { arrive, createChannels, depart } from './channels.ts';
import { find } from './finding.ts';
import { createMarks } from './marks.ts';
import { createMending } from './mending.ts';
import { threadOf } from './threads.ts';
import { createCalls } from './calls.ts';
import { createBriefings } from './briefings.ts';
import { createHolders } from './holders.ts';
import { createCorrections } from './corrections.ts';
import { createFirstSkill } from './first-skill.ts';
import { createLearning } from './learning.ts';
import { createLessons } from './lessons.ts';
import { createMatters } from './matters.ts';
import type { Kit, Signal, WorkOptions } from './model.ts';
import { createCaps } from './caps.ts';
import { createEnding } from './ending.ts';
import { createPasses } from './passes.ts';
import { createReach } from './reach.ts';
import { createReading } from './reading.ts';
import { createRequests } from './requests.ts';
import { review } from './review.ts';
import { createStarts } from './starts.ts';
import { leaveTalk, talkOn, membersOf, setMembers } from './talks.ts';
import { leaveProjects, projects, removeProject, saveProject, tickStep } from './projects.ts';
import { giveSkill, removeSkill, restoreSkill, saveSkill, skill, skills } from './skills.ts';
import { skillVersions } from './skill-versions.ts';
import { createChangeTrials } from './change-trials.ts';
import { leaveTeams, removeTeam, teams } from './teams.ts';
import { tidy } from './tidy.ts';
import { createTrials } from './trials.ts';
import { createTrust } from './trust.ts';
import { createWaking } from './waking.ts';
import { createWatches } from './watches.ts';
import { createWords } from './words.ts';

type Tail<T extends unknown[]> = T extends [unknown, ...infer Rest] ? Rest : never;

/** Puts the parts of the engine together. Each knows only those made before it. */
export function createWork({
  base,
  actions = [],
  tell,
  answersFor,
  limits = async () => new Map(),
  within = async () => null,
  peopleNames,
  people,
  reads = false,
  zoneOf = async () => 'UTC',
  briefingTitle = async () => '…',
  aims = async () => new Map(),
}: WorkOptions) {
  const kit: Kit = {
    base,
    kinds: new Map(actions.map((a) => [a.name, a])),
    signal: async (tx: Scoped, s: Signal) => tell?.(tx, s),
    answersFor,
    limits,
    within,
    peopleNames,
    people,
    reads,
    zoneOf,
    briefingTitle,
  };
  const holders = createHolders(kit);
  const requests = createRequests({ ...kit, ...holders });
  const matters = createMatters({ ...kit, ...holders, ...requests });
  const aside = createAside({ ...kit, ...holders, ...matters });
  const starts = createStarts({ ...kit, ...holders, ...matters });
  const waking = createWaking({ ...kit, ...holders, ...matters });
  const words = createWords({ ...kit, ...holders, ...matters, ...waking });
  const channels = createChannels(kit);
  const marks = createMarks({ ...kit, ...matters, ...waking });
  const mending = createMending({ ...kit, ...matters, ...waking, ...words });
  const calls = createCalls({ ...kit, ...holders, ...matters });
  const reach = createReach({ ...kit, ...holders, ...matters, ...waking });
  const trust = createTrust({ ...kit, ...holders, ...requests });
  const caps = createCaps(kit);
  const ending = createEnding({ ...kit, ...matters, ...words, ...requests, ...calls, ...caps });
  const passes = createPasses({
    ...kit,
    ...holders,
    ...requests,
    ...matters,
    ...waking,
    ...words,
    ...calls,
    ...reach,
    ...trust,
  });
  const lessons = createLessons({ ...kit, ...requests });
  const corrections = createCorrections(kit);
  const firstSkill = createFirstSkill({ ...kit, ...holders, ...requests });
  const learning = createLearning({
    ...kit,
    ...holders,
    ...requests,
    ...corrections,
    ...firstSkill,
  });
  const answers = createAnswers({
    ...kit,
    ...holders,
    ...requests,
    ...matters,
    ...lessons,
    ...corrections,
    ...learning,
    ...trust,
  });
  const briefings = createBriefings({ ...kit, ...holders, ...matters });
  const watches = createWatches({ ...kit, ...holders, ...matters });
  const trials = createTrials({ ...kit, ...holders, ...matters });
  const changeTrials = createChangeTrials({ ...kit, ...holders, ...learning, ...trials });
  const reading = createReading({ ...kit, ...holders, ...requests, ...matters });

  return {
    actions: [...kit.kinds.values()],
    agents: holders.agents,
    agent: holders.agent,
    saveAgent: holders.saveAgent,
    removeAgent: async (tx: Scoped, id: string) => {
      await holders.removeAgent(tx, id);
      await leaveProjects(tx, id);
      await briefings.removeBriefings(tx, { agent: id });
    },
    review,
    lessons: lessons.lessons,
    propose: lessons.propose,
    saveLesson: lessons.saveLesson,
    forget: lessons.forget,
    learned: lessons.learned,
    skills,
    skill,
    saveSkill,
    restoreSkill,
    giveSkill,
    removeSkill,
    skillVersions,
    opening: learning.opening,
    learningWords: learning.learningWords,
    proposeChange: learning.proposeChange,
    proposeSkill: firstSkill.proposeSkill,
    skillChange: learning.skillChange,
    afterChange: learning.afterChange,
    reliability: learning.reliability,
    correctedIn: learning.correctedIn,
    wrote: corrections.wrote,
    tryChange: changeTrials.tryChange,
    changeTried: changeTrials.changeTried,
    caps: caps.caps,
    saveCaps: caps.saveCaps,
    capped: caps.capped,
    calledSince: caps.calledSince,
    trusts: trust.trusts,
    askAgain: trust.askAgain,
    teams,
    saveTeam: holders.saveTeam,
    removeTeam,
    projects,
    aims,
    saveProject,
    tickStep: async (tx: Scoped, ...step: Tail<Parameters<typeof tickStep>>) => {
      const moved = await tickStep(tx, ...step);
      await kit.signal(tx, { kind: 'project.moved' });
      return moved;
    },
    removeProject,
    /** Someone goes: their teams and their projects go on without them. */
    leave: async (tx: Scoped, who: string) => {
      await leaveTeams(tx, who);
      await leaveProjects(tx, who);
      await depart(tx, who);
    },
    /** Someone new in the company. */
    arrive,
    ...channels,
    ...marks,
    edit: mending.edit,
    takeBack: mending.remove,
    stop: mending.stop,
    find,
    threadOf,
    seenIn: words.seenIn,
    attributions: holders.attributions,
    saveAttribution: holders.saveAttribution,
    removeAttribution: holders.removeAttribution,
    openCase: matters.openCase,
    open: words.open,
    setMembers: (tx: Scoped, id: string, members: unknown) =>
      words.inTalk(tx, id, () => setMembers(tx, id, members)),
    setLead: waking.setLead,
    leadOf: waking.leadOf,
    givenTo: waking.givenTo,
    reading: waking.reading,
    route: waking.route,
    chooseAgent: waking.choose,
    leaveTalk: (tx: Scoped, id: string, who: string) =>
      words.inTalk(tx, id, () => leaveTalk(tx, id, who)),
    peopleNames: async (tx: Scoped, ids: string[]) =>
      (await peopleNames?.(tx, ids)) ?? new Map<string, string>(),
    membersOf,
    present: waking.present,
    seen: words.seen,
    silent: words.silent,
    reveal: reach.reveal,
    accessTogether: reach.accessTogether,
    hearers: reach.hearers,
    setCase: matters.setCase,
    replan: matters.replan,
    ...aside,
    publish: matters.publish,
    say: words.say,
    requests: requests.requests,
    request: requests.request,
    askChange: requests.askChange,
    askAccess: requests.askAccess,
    handOver: requests.handOver,
    handBack: requests.handBack,
    decidedFor: requests.decidedFor,
    settled: requests.settled,
    answer: answers.answer,
    sumUp: calls.sumUp,
    startCall: calls.startCall,
    heard: calls.heard,
    endCall: calls.endCall,
    holdCall: calls.holdCall,
    voiceUsed: calls.voiceUsed,
    dictated: calls.dictated,
    claim: passes.claim,
    byToken: passes.byToken,
    current: passes.current,
    deliver: passes.deliver,
    act: passes.act,
    question: passes.question,
    linksExist: passes.linksExist,
    showChange: passes.showChange,
    later: passes.later,
    clockOf: passes.clockOf,
    zoneOf,
    briefings: briefings.briefings,
    setBriefing: briefings.setBriefing,
    removeBriefings: briefings.removeBriefings,
    ringBriefing: briefings.ringBriefing,
    lookNow: briefings.lookNow,
    whatChanged: briefings.whatChanged,
    watchFor: watches.watchFor,
    ringWatch: watches.ringWatch,
    judge: briefings.judge,
    lastBriefings: briefings.lastBriefings,
    recordsMoved: async (tx: Scoped, change: Change) => {
      await starts.recordsMoved(tx, change);
      const works = await corrections.noticed(tx, change);
      await learning.learnFrom(tx, works);
      await trust.weigh(tx, works);
    },
    talkOn,
    ring: starts.ring,
    startNow: starts.startNow,
    goOn: starts.goOn,
    goAhead: matters.goAhead,
    around,
    examples: trials.examples,
    tryOut: trials.tryOut,
    finish: ending.finish,
    begin: answers.begin,
    ended: answers.ended,
    tidy,
    lose: ending.lose,
    cases: reading.cases,
    titles: reading.titles,
    linked: reading.linked,
    recent: reading.recent,
    busy: reading.busy,
    isOpen: reading.isOpen,
    story: reading.story,
  };
}
export type Work = ReturnType<typeof createWork>;
