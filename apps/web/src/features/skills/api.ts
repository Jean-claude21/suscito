import type { ListedSkill, Skill } from '@kete/work';
import { ApiError, call, type Json, useCompany, useRead } from '../../shared/api.ts';
import type { Team } from '../../shared/team.tsx';

export type SkillJ = Json<ListedSkill>;
export interface SkillDocumentJ {
  id: string;
  name: string;
  program: boolean;
  size?: number;
}
export type WholeSkill = Json<Skill> & { documents: SkillDocumentJ[] };
/** One read from elsewhere, not kept yet. */
export interface ReadSkill {
  name: string;
  about: string;
  text: string;
  documents: SkillDocumentJ[];
}
/** Several in the same folder: one is chosen. */
export interface Several {
  several: { path: string; name: string; about: string }[];
}
/** Who has it: `everyone`, `agent:…`, `team:…`. */
export type Holder = string;

export const useSkills = () => useRead<SkillJ[]>(['skills'], '/skills');
export const useSkill = (id: string) => useRead<WholeSkill>(['skills', id], `/skills/${id}`);

export const holdersOf = (skill: { id: string; everyone: boolean }, { work }: Team): Holder[] => [
  ...(skill.everyone ? ['everyone'] : []),
  ...(work?.teams ?? [])
    .filter((x) => x.definition.skills.includes(skill.id))
    .map((x) => `team:${x.id}`),
  ...(work?.agents ?? [])
    .filter((x) => x.definition.skills.includes(skill.id))
    .map((x) => `agent:${x.id}`),
];

/** Who manages changes any; who leads, those their teams alone have. */
export function useMayShape() {
  const { mayManage, mayWork, me } = useCompany();
  return (skill: SkillJ | WholeSkill, team: Team) => {
    if (mayManage) return true;
    const holders = holdersOf(skill, team);
    return (
      mayWork &&
      holders.length > 0 &&
      holders.every((h) =>
        team.teams.some((x) => `team:${x.id}` === h && x.definition.lead === me.id),
      )
    );
  };
}

/** Sends a file, or a folder made into one, to be read. */
export async function sendToRead(
  path: string,
  { name, bytes }: { name: string; bytes: Blob },
  where?: string,
): Promise<ReadSkill | Several> {
  const query = new URLSearchParams({ name, ...(where !== undefined && { where }) });
  const answer = await fetch(`${path}/skills/read?${query}`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: bytes,
  }).catch(() => {
    throw new ApiError('offline', 0);
  });
  const read = await answer.json().catch(() => null);
  if (!answer.ok) throw new ApiError(read?.error?.code ?? 'internal', answer.status);
  return read as ReadSkill | Several;
}
export const readLink = (path: string, link: string, where?: string) =>
  call<ReadSkill | Several>('POST', `${path}/skills/link`, {
    link,
    ...(where !== undefined && { where }),
  });
export const give = (path: string, skill: string, to: Holder, given: boolean) =>
  call(given ? 'PUT' : 'DELETE', `${path}/skills/${skill}/on/${to}`);
