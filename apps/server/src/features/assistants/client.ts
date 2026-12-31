// A program that asks to be let in. What it says of itself is signed and given back to it: nothing is kept.
import { KeteError } from '@kete/core';
import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];
// What a browser would run or read rather than follow.
const UNSAFE = ['javascript:', 'data:', 'vbscript:', 'file:', 'blob:', 'about:', 'ws:', 'wss:'];

const parsed = (text: string) => (URL.canParse(text) ? new URL(text) : null);
/** Another site in https, this very computer, or a program that has its own kind of address. */
function isPlace(text: string): boolean {
  const url = parsed(text);
  if (!url || url.hash || url.username || url.password || UNSAFE.includes(url.protocol))
    return false;
  return url.protocol !== 'http:' || LOOPBACK.includes(url.hostname);
}

const Registered = z.object({
  client_name: z.string().trim().min(1).max(200).catch('MCP'),
  redirect_uris: z.array(z.string().max(500).refine(isPlace)).min(1).max(10),
});
const Kept = z.object({ n: z.string(), r: z.array(z.string()) });
export interface Client {
  name: string;
  places: string[];
}

export function createClients(secret: string) {
  const key = Buffer.from(hkdfSync('sha256', secret, 'suscito', 'assistants', 32));
  const sign = (body: string) => createHmac('sha256', key).update(body).digest('base64url');

  function register(raw: unknown) {
    const read = Registered.safeParse(raw);
    if (!read.success) throw new KeteError('invalid_redirect_uri', 400);
    const { client_name, redirect_uris } = read.data;
    const name = client_name.slice(0, 60).trim();
    const body = Buffer.from(JSON.stringify({ n: name, r: redirect_uris })).toString('base64url');
    return {
      client_id: `${body}.${sign(body)}`,
      client_name: name,
      redirect_uris,
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    };
  }
  function read(id: string): Client {
    const [body = '', given = ''] = id.split('.');
    const own = Buffer.from(sign(body));
    const theirs = Buffer.from(given);
    if (own.length !== theirs.length || !timingSafeEqual(own, theirs))
      throw new KeteError('client_unknown', 400);
    const { n, r } = Kept.parse(JSON.parse(Buffer.from(body, 'base64url').toString()));
    return { name: n, places: r };
  }
  return { register, read };
}
export type Clients = ReturnType<typeof createClients>;

/** One of the places it announced. On this computer the port changes at each start. */
export function mayReturn(client: Client, to: string): boolean {
  if (client.places.includes(to)) return true;
  const asked = parsed(to);
  if (!asked || asked.protocol !== 'http:' || !isPlace(to)) return false;
  return client.places.some((place) => {
    const known = parsed(place)!;
    return (
      known.protocol === 'http:' &&
      known.hostname === asked.hostname &&
      known.pathname === asked.pathname &&
      known.search === asked.search
    );
  });
}
/** What a person recognises of a place: a site, their computer, or a program. */
export const hostOf = (to: string) => {
  const url = new URL(to);
  return (url.host || url.protocol.slice(0, -1)).slice(0, 200);
};
