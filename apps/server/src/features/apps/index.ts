export { appRoutes } from './routes.ts';
export {
  type AppFile,
  type AppFileInput,
  Icon,
  INSTALLER,
  Key,
  readApp,
  renamed,
} from './shape.ts';
export {
  alone,
  fits,
  fold,
  free,
  install,
  type Installed,
  type Look,
  live,
  type Reused,
} from './install.ts';
export { less, teamWithout, withoutPeople } from './less.ts';
export { bringPeople } from './people.ts';
export { build, type Built } from './build.ts';
export { part } from './part.ts';
export * as ready from './ready/tables.ts';
export { apps, appsOpenTo, hangView, holdApp, type OpenApp } from './pages.ts';
export type { InstalledApp, Removal } from './remove.ts';
export { appFrom, askApp } from './sentence.ts';
