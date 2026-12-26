import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A browser and the service that carries its notices, on this machine: opens what was sealed for it. */
export async function createTestDevice() {
  const curve = createECDH('prime256v1');
  const own = curve.generateKeys();
  const auth = randomBytes(16);
  const got: { notice: any; headers: Record<string, unknown> }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  const service = { answers: 201 };

  const open = (sealed: Buffer) => {
    const salt = sealed.subarray(0, 16);
    const from = sealed.subarray(21, 21 + sealed[20]!);
    const body = sealed.subarray(21 + sealed[20]!);
    const part = (key: Uint8Array, by: Uint8Array, what: Buffer, long: number) =>
      Buffer.from(hkdfSync('sha256', key, by, what, long));
    const info = Buffer.concat([Buffer.from('WebPush: info\0'), own, from]);
    const first = part(curve.computeSecret(from), auth, info, 32);
    const key = part(first, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
    const nonce = part(first, salt, Buffer.from('Content-Encoding: nonce\0'), 12);
    const opener = createDecipheriv('aes-128-gcm', key, nonce);
    opener.setAuthTag(body.subarray(-16));
    const text = Buffer.concat([opener.update(body.subarray(0, -16)), opener.final()]);
    return JSON.parse(text.subarray(0, text.lastIndexOf(2)).toString()) as unknown;
  };
  const http = createServer((request, answer) => {
    const parts: Buffer[] = [];
    request.on('data', (p: Buffer) => parts.push(p));
    request.on('end', () => {
      if (service.answers < 300)
        got.push({ notice: open(Buffer.concat(parts)), headers: request.headers });
      answer.writeHead(service.answers).end();
    });
  });
  await new Promise<void>((ok) => http.listen(0, '127.0.0.1', ok));
  return {
    got,
    service,
    subscription: {
      endpoint: `http://127.0.0.1:${(http.address() as AddressInfo).port}/${randomBytes(8).toString('hex')}`,
      keys: { p256dh: own.toString('base64url'), auth: auth.toString('base64url') },
    },
    async stop() {
      http.closeAllConnections();
      await new Promise((ok) => http.close(ok));
    },
  };
}
export type TestDevice = Awaited<ReturnType<typeof createTestDevice>>;
