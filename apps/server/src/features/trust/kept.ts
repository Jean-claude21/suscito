import type { Actor, Scoped } from '@kete/core';
import { nameOf, note } from '../history/index.ts';

const line = async (tx: Scoped, by: Actor, on: string, did: string) => {
  const name = (await nameOf(tx, 'step', on))?.name;
  await note(tx, by, { what: 'step', did, on, ...(name && { name }) });
  return name ?? '';
};
/** Someone let an agent do this work without being asked. */
export const decidedTrust = (tx: Scoped, by: Actor, attribution: string) =>
  line(tx, by, attribution, 'alone');
/** Corrected too often, it asks again by itself. Gives the name of the work. */
export const wentBack = (tx: Scoped, agent: string, attribution: string) =>
  line(tx, { kind: 'agent', id: agent }, attribution, 'asks_again');
