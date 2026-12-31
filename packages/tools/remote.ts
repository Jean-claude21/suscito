// Speaks with one service, by the protocol of tools (MCP), signing in there when it asks to.
import { randomBytes } from 'node:crypto';
import {
  Client,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
  type StoredOAuthClientInformation,
  type StoredOAuthTokens,
  StreamableHTTPClientTransport,
  UnauthorizedError,
} from '@modelcontextprotocol/client';
import { KeteError } from '@kete/core';
import type { Reach } from './net.ts';

/** What opens a service. It is kept sealed, and leaves this module for that service only. */
export interface Secret {
  key?: { header: string; value: string };
  clients?: Record<string, StoredOAuthClientInformation>;
  tokens?: StoredOAuthTokens;
  verifier?: string;
  /** What finds this connection again when a person comes back from the service. */
  mark?: string;
  state?: string;
  discovery?: OAuthDiscoveryState;
}
export interface RemoteTool {
  name: string;
  title: string;
  description: string;
  /** It changes nothing there: the service says so. */
  reads: boolean;
  schema: Record<string, unknown>;
}
export interface RemoteAnswer {
  text: string;
  /** The service says no. */
  refused: boolean;
  images: { type: string; data: string }[];
}
/** To be signed in by a person, at this address. */
export class SignIn extends Error {
  readonly at: string;
  constructor(at: string) {
    super('sign in');
    this.at = at;
  }
}

export interface RemoteOptions {
  reach: Reach;
  /** The name the services show when a person signs in. */
  name: string;
  /** Where they send the person back. */
  back: string;
  /** Where this application describes itself, for services that read it rather than register it. */
  about?: string;
  patience?: number;
}

const TOOLS = 200;
const WORDS = 20_000;
const PICTURE = 5 * 2 ** 20;
const cut = (words: string, most: number) =>
  words.length > most ? `${words.slice(0, most)}\n[cut: too long]` : words;

export function createRemote({ reach, name, back, about, patience = 60_000 }: RemoteOptions) {
  const card = {
    client_name: name,
    redirect_uris: [back],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    application_type: 'web' as const,
  };

  /** Reads and completes `secret` in place: whoever holds it keeps it afterwards. */
  function signing(secret: Secret): OAuthClientProvider {
    return {
      redirectUrl: back,
      clientMetadata: card,
      ...(about ? { clientMetadataUrl: about } : {}),
      state: () =>
        (secret.state ??= [secret.mark, randomBytes(24).toString('base64url')]
          .filter(Boolean)
          .join('.')),
      clientInformation: (at) => (at ? secret.clients?.[at.issuer] : undefined),
      saveClientInformation(info, at) {
        if (at) secret.clients = { ...secret.clients, [at.issuer]: info };
      },
      tokens: () => secret.tokens,
      saveTokens(tokens) {
        // Some give the lasting token once only.
        secret.tokens = {
          ...(secret.tokens?.refresh_token ? { refresh_token: secret.tokens.refresh_token } : {}),
          ...tokens,
        };
      },
      saveCodeVerifier(verifier) {
        secret.verifier = verifier;
      },
      codeVerifier() {
        if (!secret.verifier) throw new Error('nobody is signing in');
        return secret.verifier;
      },
      saveDiscoveryState(found) {
        secret.discovery = found;
      },
      discoveryState: () => secret.discovery,
      invalidateCredentials(what) {
        if (what === 'all' || what === 'tokens') delete secret.tokens;
        if (what === 'all' || what === 'client') delete secret.clients;
        if (what === 'all' || what === 'verifier') delete secret.verifier;
        if (what === 'all' || what === 'discovery') delete secret.discovery;
      },
      redirectToAuthorization(url) {
        // Shown to the person as a link: nothing but a page of the web.
        if (!/^https?:$/.test(url.protocol)) throw new KeteError('address_refused', 422);
        throw new SignIn(url.href);
      },
    };
  }

  const line = (url: string, secret: Secret, by: Reach = reach) =>
    new StreamableHTTPClientTransport(new URL(url), {
      fetch: by as never,
      ...(secret.key
        ? { requestInit: { headers: { [secret.key.header]: secret.key.value } } }
        : { authProvider: signing(secret) }),
      reconnectionOptions: {
        maxRetries: 0,
        initialReconnectionDelay: 1000,
        maxReconnectionDelay: 1000,
        reconnectionDelayGrowFactor: 1,
      },
    });

  async function open<T>(url: string, secret: Secret, job: (client: Client) => Promise<T>) {
    const client = new Client({ name, version: '1.0.0' });
    let closed = false;
    const transport = line(url, secret, async (to, init) => {
      const answer = await reach(to, init);
      if (new URL(to).href === new URL(url).href) closed = answer.status === 401;
      return answer;
    });
    try {
      await client.connect(transport, { timeout: patience });
      return await job(client);
    } catch (error) {
      // Turned away, and with nowhere to sign in: only a key opens it.
      if (closed && !(error instanceof SignIn))
        throw secret.tokens
          ? new UnauthorizedError()
          : new KeteError(secret.key ? 'key_refused' : 'key_needed', 422);
      throw error;
    } finally {
      // Politely, and without waiting for it.
      if (transport.sessionId) void transport.terminateSession().catch(() => {});
      setTimeout(() => void client.close().catch(() => {}), 50).unref();
    }
  }

  return {
    card,
    /** The tools a service offers. Fails with `SignIn` when a person must sign in first. */
    tools: (url: string, secret: Secret): Promise<RemoteTool[]> =>
      open(url, secret, async (client) => {
        if (!client.getServerCapabilities()?.tools) return [];
        const { tools } = await client.listTools(undefined, { timeout: patience });
        return tools.slice(0, TOOLS).map((t) => {
          const schema = t.inputSchema as Record<string, unknown>;
          return {
            name: t.name.slice(0, 200),
            title: (t.title ?? t.annotations?.title ?? t.name).trim().slice(0, 120),
            description: (t.description ?? '').trim().slice(0, 2000),
            reads: t.annotations?.readOnlyHint === true,
            schema: JSON.stringify(schema).length > WORDS ? { type: 'object' } : schema,
          };
        });
      }),
    call: (
      url: string,
      secret: Secret,
      tool: string,
      input: Record<string, unknown>,
    ): Promise<RemoteAnswer> =>
      open(url, secret, async (client) => {
        const told = await client.callTool(
          { name: tool, arguments: input },
          { timeout: patience, maxTotalTimeout: patience },
        );
        const words: string[] = [];
        const images: RemoteAnswer['images'] = [];
        for (const part of told.content) {
          if (part.type === 'text') words.push(part.text);
          else if (part.type === 'image' && images.length < 4 && part.data.length < PICTURE)
            images.push({ type: part.mimeType, data: part.data });
          else if (part.type === 'resource' && 'text' in part.resource)
            words.push(part.resource.text);
          else if (part.type === 'resource_link') words.push(`${part.name}: ${part.uri}`);
        }
        if (!words.length && told.structuredContent)
          words.push(JSON.stringify(told.structuredContent));
        return {
          text: cut(words.join('\n\n'), WORDS),
          refused: told.isError === true,
          images,
        };
      }),
    /** The person is back from there: takes what they were given. */
    async signedIn(url: string, secret: Secret, params: URLSearchParams): Promise<void> {
      if (!secret.state || params.get('state') !== secret.state)
        throw new KeteError('sign_in_failed', 422);
      if (params.has('error')) throw new KeteError('sign_in_refused', 422);
      await line(url, secret).finishAuth(params);
      delete secret.state;
      delete secret.verifier;
    },
  };
}
export type Remote = ReturnType<typeof createRemote>;
export { UnauthorizedError };
