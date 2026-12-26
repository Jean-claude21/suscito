import type { Database } from '@kete/core';
import type { FileStore } from '@kete/files';
import { createPush, keysFrom } from '@kete/push';
import {
  checkAddress,
  createConnections,
  createRemote,
  createSeal,
  publicFetch,
} from '@kete/tools';
import { createAccounts } from './features/accounts/index.ts';
import { createApp } from './app.ts';
import { createAssistants } from './features/assistants/index.ts';
import { createCompanies } from './features/companies/index.ts';
import { createEngine } from './engine.ts';
import { createHub } from './platform/hub.ts';
import type { Mailer } from './platform/mail.ts';
import type { MailIn } from './platform/mail-in.ts';
import type { Pages } from './platform/pages.ts';
import { createPlaces, type PlacesOptions } from './features/machines/index.ts';

export interface ServerOptions extends Pick<
  PlacesOptions,
  'sandbox' | 'sandboxFor' | 'quiet' | 'patience'
> {
  db: Database;
  mailer: Mailer;
  mailIn?: MailIn;
  publicUrl: string;
  /** Where the bytes of the files are. */
  store: FileStore;
  version: string;
  /** Seals what opens the services people connect. */
  secretsKey: string;
  /** For tests only: the services are on this machine. */
  anywhere?: boolean;
  pages?: Pages;
  /** The program of the machines, ready to install. */
  machine?: Uint8Array;
  log(message: string, error?: unknown): void;
}

export function createServer(options: ServerOptions) {
  const { db, mailer, mailIn, publicUrl, anywhere = false, log } = options;
  const reach = publicFetch({ anywhere });
  const hub = createHub();
  const places = createPlaces({ ...options, hub });
  const remote = createRemote({
    reach,
    name: 'Suscito',
    back: `${publicUrl}/tools/back`,
    ...(publicUrl.startsWith('https:') ? { about: `${publicUrl}/tools/client.json` } : {}),
  });
  const seal = createSeal(options.secretsKey);
  const connections = createConnections({ db, seal, remote, anywhere });
  const push = createPush({
    db,
    keys: keysFrom(options.secretsKey),
    contact: 'mailto:contact@kete.digital',
    reach,
    check: anywhere ? () => {} : checkAddress,
    log,
  });
  const companies = createCompanies(db, mailer, publicUrl, mailIn?.domain);
  const engine = createEngine({
    ...options,
    hub,
    connections,
    push,
    seal,
    reach,
    wanted: places.wanted,
    mailOf: companies.mailOf,
  });
  const accounts = createAccounts(db, mailer, publicUrl);
  const assistants = createAssistants(db);
  return {
    app: createApp({
      ...options,
      hub,
      engine,
      accounts,
      companies,
      assistants,
      places,
      connections,
      push,
      card: remote.card,
    }),
    engine,
    places,
  };
}
