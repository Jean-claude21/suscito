import { z } from 'zod';

/** Who does something: a person, an agent, or the system itself. */
export const ActorSchema = z.object({
  kind: z.enum(['person', 'agent', 'system']),
  id: z.string().min(1).max(80),
});
export type Actor = z.infer<typeof ActorSchema>;

export const sameActor = (a: Actor, b: Actor) => a.kind === b.kind && a.id === b.id;
