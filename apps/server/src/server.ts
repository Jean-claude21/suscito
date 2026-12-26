import type { Database } from '@kete/core';
import type { FileStore } from '@kete/files';
import { createAccounts } from './features/accounts/index.ts';
import { createApp } from './app.ts';
import { createCompanies } from './features/companies/index.ts';
import { createEngine } from './engine.ts';
import { createHub } from './platform/hub.ts';
import type { Mailer } from './platform/mail.ts';
import type { Pages } from './platform/pages.ts';
import { createPlaces, type PlacesOptions } from './features/machines/index.ts';

export interface ServerOptions extends Pick<
  PlacesOptions,
  'sandbox' | 'sandboxFor' | 'quiet' | 'patience'
> {
  db: Database;
  mailer: Mailer;
  publicUrl: string;
  /** Where the bytes of the files are. */
  store: FileStore;
  version: string;
  pages?: Pages;
  /** The program of the machines, ready to install. */
  machine?: Uint8Array;
  log(message: string, error?: unknown): void;
}

export function createServer(options: ServerOptions) {
  const { db, mailer, publicUrl } = options;
  const hub = createHub();
  const places = createPlaces({ ...options, hub });
  const engine = createEngine({ ...options, hub, wanted: places.wanted });
  const accounts = createAccounts(db, mailer, publicUrl);
  const companies = createCompanies(db, mailer, publicUrl);
  return {
    app: createApp({ ...options, hub, engine, accounts, companies, places }),
    engine,
    places,
  };
}
