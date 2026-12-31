import type { Copies } from '@kete/copies';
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
import { createCalling } from './features/calls/index.ts';
import { createEngine } from './engine.ts';
import { createHub } from './platform/hub.ts';
import type { Mailer } from './platform/mail.ts';
import type { MailIn } from './platform/mail-in.ts';
import type { Reader } from './platform/reader.ts';
import type { Voice } from './platform/voice.ts';
import type { Pages } from './platform/pages.ts';
import { createLinks } from './features/skills/index.ts';
import { createPlaces, type PlacesOptions } from './features/machines/index.ts';

export interface ServerOptions extends Pick<
  PlacesOptions,
  'sandbox' | 'sandboxFor' | 'quiet' | 'patience'
> {
  db: Database;
  mailer: Mailer;
  mailIn?: MailIn;
  /** The address our own messages leave from. */
  mailFrom?: string;
  publicUrl: string;
  /** Where the bytes of the files are. */
  store: FileStore;
  version: string;
  /** The copies of each night, to say whether the last one is recent. */
  copies?: Pick<Copies, 'state'>;
  /** Seals what opens the services people connect. */
  secretsKey: string;
  /** Hears and speaks: without it, no calls. */
  voice?: Voice;
  /** Says to whom a message goes, when it names no one. Without it, to the agent of the group. */
  reader?: Reader;
  /** Seconds of it a company may use in a day. */
  voiceSeconds?: number;
  /** When given, only these addresses and invited ones may create an account. */
  signUpFor?: string[];
  /** For tests only: the services are on this machine. */
  anywhere?: boolean;
  pages?: Pages;
  /** The program of the machines, ready to install. */
  machine?: Uint8Array;
  log(message: string, error?: unknown): void;
}

export function createServer(options: ServerOptions) {
  const { db, mailer, publicUrl, anywhere = false, log } = options;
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
  const companies = createCompanies(db, mailer, publicUrl);
  const engine = createEngine({
    ...options,
    hub,
    connections,
    push,
    seal,
    reach,
    wanted: places.wanted,
  });
  const calling = createCalling();
  const accounts = createAccounts(db, mailer, publicUrl, options.signUpFor);
  const assistants = createAssistants(db);
  return {
    app: createApp({
      voiceSeconds: 3600,
      ...options,
      calling,
      fetchSkill: createLinks(reach),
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
    calling,
  };
}
