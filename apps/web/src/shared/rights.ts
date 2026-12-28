import { type Role, useCompany, useRead } from './api.ts';

export type Level = 'none' | 'read' | 'mine' | 'write';
interface Mine {
  role: Role;
  cases: 'none' | 'read' | 'write';
  /** The models they see. */
  models: Record<string, Level>;
}
/** What one may do here, to show only the gestures that will be accepted. */
export function useMay() {
  const { mayWork } = useCompany();
  const { data } = useRead<Mine>(['rights', 'mine'], '/rights/mine');
  return {
    seesCases: data?.cases !== 'none',
    /** In a case; in a talk, whoever is there speaks. */
    onCases: mayWork && (data?.cases ?? 'write') === 'write',
    /** One made a moment ago is not told of yet: the server decides. */
    write: (model: string | undefined) =>
      mayWork && !!model && !['none', 'read'].includes(data?.models[model] ?? 'write'),
  };
}
