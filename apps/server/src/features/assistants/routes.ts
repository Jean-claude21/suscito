import { KeteError } from '@kete/core';
import { read } from '@kete/work';
import type { Context } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { type App, id, json, type Services } from '../../platform/http.ts';
import { Level } from './assistants.ts';
import { createClients, hostOf, mayReturn } from './client.ts';

const Name = z.string().trim().min(1).max(60);
/** Where one is sent to say yes, as a program writes it. */
const Asked = z.object({
  client_id: z.string().max(8000),
  redirect_uri: z.string().max(500),
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  state: z.string().max(2000).optional(),
});

type Given = Services & { secretsKey: string };

/** How a program finds its way by itself, from the one address it was given (OAuth 2.1). */
export function oauthRoutes(app: App, { assistants, publicUrl, secretsKey }: Given) {
  const clients = createClients(secretsKey);
  // Read by programs that live in a page of another site: nothing here depends on a cookie.
  app.use('/.well-known/*', cors());
  app.use('/oauth/register', cors());
  app.use('/oauth/token', cors());
  const resource = (c: Context) =>
    c.json({
      resource: `${publicUrl}/mcp`,
      authorization_servers: [publicUrl],
      bearer_methods_supported: ['header'],
      resource_name: 'Suscito',
    });
  app.get('/.well-known/oauth-protected-resource', resource);
  app.get('/.well-known/oauth-protected-resource/mcp', resource);
  app.get('/.well-known/oauth-authorization-server', (c) =>
    c.json({
      issuer: publicUrl,
      authorization_endpoint: `${publicUrl}/oauth/authorize`,
      token_endpoint: `${publicUrl}/oauth/token`,
      registration_endpoint: `${publicUrl}/oauth/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      authorization_response_iss_parameter_supported: true,
    }),
  );
  app.post('/oauth/register', async (c) => {
    try {
      return c.json(clients.register(await json(c)), 201);
    } catch (error) {
      if (!(error instanceof KeteError)) throw error;
      return c.json({ error: error.code }, 400);
    }
  });
  // The page itself says what is wrong: nobody is sent to an address that was not announced.
  app.get('/oauth/authorize', (c) => {
    const { search } = new URL(c.req.url);
    return c.redirect(`/allow${search}`, 302);
  });
  app.post('/oauth/token', async (c) => {
    const form = (await c.req.parseBody()) as Record<string, string>;
    const wrong = (error: string) => c.json({ error }, 400);
    c.header('cache-control', 'no-store');
    try {
      const given =
        form.grant_type === 'authorization_code'
          ? await assistants.exchange(
              String(form.code),
              String(form.code_verifier),
              String(form.redirect_uri),
            )
          : form.grant_type === 'refresh_token'
            ? await assistants.refresh(String(form.refresh_token))
            : null;
      if (!given) return wrong('unsupported_grant_type');
      return c.json({
        access_token: given.access,
        token_type: 'Bearer',
        expires_in: given.seconds,
        refresh_token: given.refresh,
      });
    } catch (error) {
      if (error instanceof KeteError) return wrong(error.code);
      throw error;
    }
  });
}

/** The page where a person says yes or no. */
export function allowRoutes(app: App, given: Given) {
  const { assistants, companies, publicUrl, secretsKey } = given;
  const clients = createClients(secretsKey);
  function known(raw: unknown) {
    const asked = Asked.safeParse(raw);
    if (!asked.success) throw new KeteError('allow_broken', 400);
    const client = clients.read(asked.data.client_id);
    if (!mayReturn(client, asked.data.redirect_uri)) throw new KeteError('allow_broken', 400);
    return { ...asked.data, name: client.name, host: hostOf(asked.data.redirect_uri) };
  }
  app.get('/v1/me/allow', (c) => {
    const { name, host } = known(c.req.query());
    return c.json({ name, host });
  });
  app.post('/v1/me/allow', async (c) => {
    const body = await json(c);
    const asked = known(body);
    const back = new URL(asked.redirect_uri);
    back.searchParams.set('iss', publicUrl);
    if (asked.state) back.searchParams.set('state', asked.state);
    if (body.yes !== true) {
      back.searchParams.set('error', 'access_denied');
      return c.json({ to: back.href });
    }
    const { company, level, name } = read(
      z.object({ company: z.uuid(), level: Level, name: Name.default(asked.name) }),
      body,
    );
    await companies.role(company, c.get('account').id);
    const code = await assistants.allow(company, c.get('account').id, {
      name,
      host: asked.host,
      level,
      challenge: asked.code_challenge,
      to: asked.redirect_uri,
    });
    back.searchParams.set('code', code);
    return c.json({ to: back.href });
  });
}

/** The assistants of whoever asks, in one company. Nobody sees those of another. */
export function assistantRoutes(co: App, { assistants, publicUrl }: Services) {
  co.get('/assistants', async (c) =>
    c.json({
      address: `${publicUrl}/mcp`,
      assistants: await assistants.of(c.get('company'), c.get('account').id),
    }),
  );
  co.post('/assistants', async (c) => {
    const { name, level } = read(z.object({ name: Name, level: Level }), await json(c));
    const key = await assistants.key(c.get('company'), c.get('account').id, name, level);
    return c.json({ key }, 201);
  });
  co.delete('/assistants/:id', async (c) => {
    await assistants.remove(c.get('company'), c.get('account').id, id(c));
    return c.body(null, 204);
  });
}
