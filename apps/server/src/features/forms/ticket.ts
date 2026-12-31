// Says that a page was open a moment before it answers: a program that only sends has none.
import { KeteError } from '@kete/core';
import { createHmac, timingSafeEqual } from 'node:crypto';

export const SOONEST = 2000;
const LATEST = 24 * 3_600_000;

export function createTickets(secret: string) {
  const sign = (token: string, at: string) =>
    createHmac('sha256', secret).update(`form ${token} ${at}`).digest();
  return {
    give(token: string): string {
      const at = String(Date.now());
      return `${at}.${sign(token, at).toString('base64url')}`;
    },
    check(token: string, ticket: string): void {
      const [at = '', mark = ''] = ticket.split('.');
      const real = sign(token, at);
      const said = Buffer.from(mark, 'base64url');
      const age = Date.now() - Number(at);
      if (said.length !== real.length || !timingSafeEqual(said, real) || !(age < LATEST))
        throw new KeteError('ticket_old', 409);
      if (age < SOONEST) throw new KeteError('too_soon', 409);
    },
  };
}
