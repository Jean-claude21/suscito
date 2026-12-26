import { z } from 'zod';

const optional = z.preprocess((v) => (v === '' ? undefined : v), z.string().optional());

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(8790),
  PUBLIC_URL: z.url().default('http://localhost:8790'),
  DATABASE_URL: z.string().min(1),
  DATABASE_OWNER_URL: optional,
  MAIL_KEY: optional,
  MAIL_FROM: z.string().default('Suscito <suscito@mail.kete.digital>'),
  /** Where e-mail comes in: the domain, what signs the news of it, and what reads it. All, or none. */
  MAIL_IN_DOMAIN: z.preprocess((v) => v || undefined, z.string().toLowerCase().optional()),
  MAIL_IN_SECRET: optional,
  MAIL_IN_KEY: optional,
  /** The host of the sandboxes. Without a key, none is offered. */
  SANDBOX_URL: optional,
  SANDBOX_KEY: optional,
  SANDBOX_TEMPLATE: optional,
  /** Who may have one: addresses, separated by commas. */
  SANDBOX_FOR: optional,
  /** Seals what opens the services people connect: 32 bytes, in base 64. */
  SECRETS_KEY: optional,
  /** The folder that keeps the files. It must outlive a new release. */
  FILES_DIR: optional,
  APP_VERSION: z.string().default('dev'),
});
export type Config = z.infer<typeof Env>;

/** Fails with the names of the bad variables, never their values. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const read = Env.safeParse(env);
  if (read.success) return read.data;
  const names = new Set(read.error.issues.map((i) => String(i.path[0])));
  throw new Error(`Bad environment variables: ${[...names].join(', ')}`);
}
