import { createHash, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { type ServerType, serve } from '@hono/node-server';
import { type Context, Hono } from 'hono';

/** An outside service, as the world has them: notes to read and to write, by the protocol of tools. */
export async function createService(way: 'open' | 'key' | 'sign-in') {
  const app = new Hono();
  const notes = ['Buy paper'];
  const wrote: string[] = [];
  /** How long a token lasts is decided here: `expire` ends them. */
  let tokens = new Set<string>();
  const renewals = new Set<string>();
  const codes = new Map<string, string>();
  const state = { silent: false, authorizations: [] as string[], renewed: 0, lost: false };
  let url = '';

  const issue = () => {
    const access = `at-${randomUUID()}`;
    const refresh = `rt-${randomUUID()}`;
    tokens.add(access);
    renewals.add(refresh);
    return { access_token: access, refresh_token: refresh, token_type: 'Bearer', expires_in: 3600 };
  };
  const enters = (c: Context) => {
    const given = c.req.header('authorization') ?? '';
    state.authorizations.push(given);
    if (way === 'open') return true;
    if (way === 'key') return given === 'Bearer a-secret-key';
    return tokens.has(given.replace('Bearer ', ''));
  };
  app.get('/.well-known/oauth-protected-resource/*', (c) =>
    way === 'sign-in'
      ? c.json({ resource: `${url}/mcp`, authorization_servers: [url] })
      : c.notFound(),
  );
  app.get('/.well-known/oauth-authorization-server', (c) =>
    way === 'sign-in'
      ? c.json({
          issuer: url,
          authorization_endpoint: `${url}/authorize`,
          token_endpoint: `${url}/token`,
          registration_endpoint: `${url}/register`,
          response_types_supported: ['code'],
          grant_types_supported: ['authorization_code', 'refresh_token'],
          code_challenge_methods_supported: ['S256'],
          token_endpoint_auth_methods_supported: ['none'],
        })
      : c.notFound(),
  );
  app.post('/register', async (c) =>
    way === 'sign-in'
      ? c.json({ ...((await c.req.json()) as object), client_id: 'client-1' }, 201)
      : c.notFound(),
  );
  // A person who says yes, at once.
  app.get('/authorize', (c) => {
    const q = c.req.query();
    const back = new URL(q.redirect_uri!);
    back.searchParams.set('state', q.state!);
    if (c.req.header('x-refuse')) back.searchParams.set('error', 'access_denied');
    else {
      const code = randomUUID();
      codes.set(code, q.code_challenge!);
      back.searchParams.set('code', code);
    }
    return c.redirect(back.href);
  });
  app.post('/token', async (c) => {
    const form = (await c.req.parseBody()) as Record<string, string>;
    if (form.grant_type === 'refresh_token') {
      if (state.lost || !renewals.delete(form.refresh_token!))
        return c.json({ error: 'invalid_grant' }, 400);
      state.renewed++;
      return c.json(issue());
    }
    const proof = createHash('sha256').update(form.code_verifier!).digest('base64url');
    if (codes.get(form.code!) !== proof) return c.json({ error: 'invalid_grant' }, 400);
    codes.delete(form.code!);
    return c.json(issue());
  });
  const text = { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] };
  app.on(['GET', 'DELETE'], '/mcp', (c) => c.body(null, 405));
  app.post('/mcp', async (c) => {
    if (!enters(c)) {
      c.header(
        'www-authenticate',
        way === 'sign-in'
          ? `Bearer resource_metadata="${url}/.well-known/oauth-protected-resource/mcp"`
          : 'Bearer',
      );
      return c.json({ error: 'who are you' }, 401);
    }
    const { id, method, params } = (await c.req.json()) as {
      id?: number;
      method: string;
      params: { name: string; protocolVersion: string; arguments: { text: string } };
    };
    if (id === undefined) return c.body(null, 202);
    const reply = (result: unknown) => c.json({ jsonrpc: '2.0', id, result });
    const says = (words: string, isError = false) =>
      reply({ content: [{ type: 'text', text: words }], isError });
    switch (method) {
      case 'initialize':
        return reply({
          protocolVersion: '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'notes', version: '1' },
        });
      case 'tools/list':
        return reply({
          tools: [
            {
              name: 'list_notes',
              title: 'List the notes',
              description: 'Every note.',
              inputSchema: { type: 'object', properties: {} },
              annotations: { readOnlyHint: true },
            },
            {
              name: 'add_note',
              title: 'Add a note',
              description: 'Writes a note.',
              inputSchema: text,
            },
          ],
        });
      case 'tools/call':
        if (params.name === 'list_notes') return says(notes.join('\n'));
        if (params.arguments.text === 'no') return says('This word is not allowed.', true);
        wrote.push(params.arguments.text);
        notes.push(params.arguments.text);
        // Done, and then the line falls.
        if (state.silent) return c.json({ oops: true }, 500);
        return says(`Kept as note ${notes.length}`);
      default:
        return c.json({ jsonrpc: '2.0', id, error: { code: -32601, message: 'unknown' } });
    }
  });
  const http = await new Promise<ServerType>((ok) => {
    const s = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, () => ok(s));
  });
  url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  return {
    url: `${url}/mcp`,
    wrote,
    state,
    expire: () => (tokens = new Set()),
    stop() {
      (http as import('node:http').Server).closeAllConnections();
      http.close();
    },
  };
}
export type Service = Awaited<ReturnType<typeof createService>>;
