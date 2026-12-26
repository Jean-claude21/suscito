import { lookup } from 'node:dns';
import { BlockList, isIP } from 'node:net';
import { KeteError } from '@kete/core';
import { Agent, fetch as reach } from 'undici';

const closed = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const)
  closed.addSubnet(net, bits, 'ipv4');
// Of the sixth version, only what is given out to the world; and not what hides an older address.
const open6 = new BlockList();
open6.addSubnet('2000::', 3, 'ipv6');
for (const [net, bits] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
] as const)
  closed.addSubnet(net, bits, 'ipv6');

/** Whether an address is one of the world, never one of the network this server is in. */
export function isPublic(address: string): boolean {
  const kind = isIP(address);
  if (kind === 4) return !closed.check(address, 'ipv4');
  return kind === 6 && open6.check(address, 'ipv6') && !closed.check(address, 'ipv6');
}

/** An answer larger than this is not read further. */
const MOST = 4 * 2 ** 20;

export type Reach = (url: string | URL, init?: RequestInit) => Promise<Response>;

/**
 * A `fetch` that reaches the world only: `https`, a public address (looked at when the connection is
 * made, so a name cannot change its answer in between), no redirect followed unseen, no answer without
 * end. `anywhere`: for tests, whose services are on this machine.
 */
export function publicFetch({ anywhere = false } = {}): Reach {
  const agent = new Agent({
    headersTimeout: 60_000,
    bodyTimeout: 60_000,
    keepAliveTimeout: 1000,
    connect: {
      timeout: 10_000,
      ...(anywhere
        ? {}
        : {
            lookup: (host, options, done) =>
              lookup(host, { ...options, all: true }, (error, found) => {
                if (error) return done(error, []);
                const all = found as unknown as { address: string; family: number }[];
                // One inside is enough to refuse them all: which one is taken is not ours to choose.
                if (!all.length || !all.every((a) => isPublic(a.address)))
                  return done(new KeteError('address_refused', 422) as never, []);
                if ((options as { all?: boolean }).all) return done(null, all as never);
                done(null, all[0]!.address as never, all[0]!.family);
              }),
          }),
    },
  });
  return async (to, init) => {
    const url = new URL(to);
    if (!anywhere) checkAddress(url);
    let answer: Response;
    try {
      answer = (await reach(url, {
        ...(init as object),
        redirect: 'manual',
        dispatcher: agent,
      })) as unknown as Response;
    } catch (error) {
      const cause = (error as { cause?: unknown }).cause;
      throw cause instanceof KeteError ? cause : error;
    }
    if (!answer.body) return answer;
    let read = 0;
    const counted = answer.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(piece, out) {
          read += piece.length;
          if (read > MOST) out.error(new KeteError('answer_too_long', 502));
          else out.enqueue(piece);
        },
      }),
    );
    return new Response(counted, {
      status: answer.status,
      statusText: answer.statusText,
      headers: [...answer.headers],
    });
  };
}

/** What can be told of an address before going there. */
export function checkAddress(url: URL): void {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (url.protocol !== 'https:' || url.username || url.password || (isIP(host) && !isPublic(host)))
    throw new KeteError('address_refused', 422);
}
