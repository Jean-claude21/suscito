import { z } from 'zod';

/** What one asks every week about the records of a model, ready to be asked again in one gesture. */
export const Task = z.object({
  id: z.uuid(),
  model: z.uuid(),
  name: z.string().trim().min(1).max(60),
  /** The words that are sent, in the name of whoever asks. */
  say: z.string().trim().min(1).max(2000),
  /** To whom. None: the agent one asks about the application. */
  agent: z.uuid().nullable().default(null),
  /** The words wait to be completed before they leave. */
  wait: z.boolean().default(false),
});
export type Task = z.infer<typeof Task>;
export type TaskInput = z.input<typeof Task>;
/** More on one model is no longer a gesture. */
export const MOST_TASKS = 8;
