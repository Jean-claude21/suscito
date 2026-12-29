import type { Right } from '@kete/work';
import { useRead } from '../../shared/api.ts';

/** A service someone connected, and what may be done with it. */
export interface ServiceJ {
  id: string;
  owner: string;
  name: string;
  host: string;
  state: 'ready' | 'lost';
  shared: boolean;
  /** The agents that may use it. Null: all of them. */
  agents: string[] | null;
  /** The teams whose agents have it too. */
  teams: string[];
  /** How far an agent goes there, when it was chosen for it. */
  modes: Record<string, { reads: 'alone' | 'ask'; writes: Right }>;
  tools: {
    name: string;
    title: string;
    description: string;
    reads: boolean;
    right: Right;
    /** Chosen for this tool: no agent goes beyond. */
    limit?: Right;
  }[];
}
export interface ServiceUseJ {
  id: string;
  agent: string;
  tool: string;
  outcome: 'done' | 'refused' | 'failed';
  at: string;
}

export const useServices = () => useRead<ServiceJ[]>(['tools'], '/tools');
export const useServiceUses = (id: string) =>
  useRead<ServiceUseJ[]>(['tools', id, 'uses'], `/tools/${id}/uses`);
