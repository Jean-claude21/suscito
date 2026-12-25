import type { Database } from '@kete/core';
import { createAccounts } from './accounts.ts';
import { createApp } from './app.ts';
import { createCompanies } from './companies.ts';
import { createEngine } from './engine.ts';
import { createHub } from './hub.ts';
import type { Mailer } from './mail.ts';
import type { Pages } from './pages.ts';

export interface ServerOptions {
  db: Database;
  mailer: Mailer;
  publicUrl: string;
  version: string;
  pages?: Pages;
  log(message: string, error?: unknown): void;
}

export function createServer(options: ServerOptions) {
  const { db, mailer, publicUrl } = options;
  const hub = createHub();
  const engine = createEngine({ ...options, hub });
  const accounts = createAccounts(db, mailer, publicUrl);
  const companies = createCompanies(db, mailer, publicUrl);
  return { app: createApp({ ...options, hub, engine, accounts, companies }), engine };
}
