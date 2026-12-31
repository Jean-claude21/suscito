// Where one comes from: the last application open, and the page left just before this one.
export interface Left {
  to: string;
  search: object;
  /** The application it was in. */
  app?: string | undefined;
}
const last = new Map<string, string>();
let here: Left | undefined;
let before: Left | undefined;

export const lastApp = (company: string) => last.get(company);
/** The page one was on before this one. A page asks while it is drawn, before it counts as open. */
export const cameFrom = (now: string) => (here?.to === now ? before : here);

export function walk(company: string, now: Left) {
  if (now.app) last.set(company, now.app);
  // The same page, looked at otherwise.
  if (here?.to !== now.to) before = here;
  here = now;
}
