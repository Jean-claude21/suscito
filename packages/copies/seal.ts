import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  type KeyObject,
  randomBytes,
} from 'node:crypto';

// mark (8) · passing key (32) · nonce (12) · sealed bytes · tag (16)
const MARK = Buffer.from('KETECPY1');
const HEAD = MARK.length + 32 + 12;
const TAG = 16;

const raw = (key: KeyObject) => Buffer.from(key.export({ format: 'jwk' }).x!, 'base64url');
const publicFrom = (bytes: Buffer) =>
  createPublicKey({
    key: { kty: 'OKP', crv: 'X25519', x: bytes.toString('base64url') },
    format: 'jwk',
  });

/** Two keys: one seals, one opens. Both in base 64. */
export function drawKeys(): { seals: string; opens: string } {
  const { publicKey, privateKey } = generateKeyPairSync('x25519');
  return {
    seals: raw(publicKey).toString('base64'),
    opens: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
  };
}

export const isSealingKey = (key: string) => Buffer.from(key, 'base64').length === 32;

const secretFor = (own: KeyObject, other: KeyObject, passing: Buffer, to: Buffer) =>
  Buffer.from(
    hkdfSync(
      'sha256',
      diffieHellman({ privateKey: own, publicKey: other }),
      Buffer.concat([passing, to]),
      'kete copy',
      32,
    ),
  );

/** Seals what passes: whoever holds the key given here cannot open it again. */
export function sealing(seals: string) {
  const to = Buffer.from(seals, 'base64');
  const passing = generateKeyPairSync('x25519');
  const from = raw(passing.publicKey);
  const nonce = randomBytes(12);
  const key = secretFor(passing.privateKey, publicFrom(to), from, to);
  return async function* (bytes: AsyncIterable<Buffer>) {
    const head = Buffer.concat([MARK, from, nonce]);
    const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(head);
    yield head;
    for await (const some of bytes) yield cipher.update(some);
    yield cipher.final();
    yield cipher.getAuthTag();
  };
}

/** Opens what was sealed. Nothing it gives is sure before the end: a copy that was altered fails there. */
export function opening(opens: string) {
  const own = createPrivateKey({
    key: Buffer.from(opens, 'base64'),
    format: 'der',
    type: 'pkcs8',
  });
  const to = raw(createPublicKey(own));
  return async function* (bytes: AsyncIterable<Buffer>) {
    let kept = Buffer.alloc(0);
    let decipher: ReturnType<typeof start> | undefined;
    const start = (head: Buffer) => {
      if (!head.subarray(0, MARK.length).equals(MARK)) throw new Error('not a copy');
      const from = head.subarray(MARK.length, MARK.length + 32);
      const key = secretFor(own, publicFrom(from), from, to);
      return createDecipheriv('aes-256-gcm', key, head.subarray(MARK.length + 32)).setAAD(head);
    };
    for await (const some of bytes) {
      kept = Buffer.concat([kept, some]);
      if (!decipher && kept.length >= HEAD) {
        decipher = start(kept.subarray(0, HEAD));
        kept = kept.subarray(HEAD);
      }
      // The end is the tag, and only the end tells where it begins.
      if (decipher && kept.length > TAG) {
        yield decipher.update(kept.subarray(0, -TAG));
        kept = kept.subarray(-TAG);
      }
    }
    if (!decipher || kept.length < TAG) throw new Error('a copy cut short');
    yield decipher.setAuthTag(kept).final();
  };
}
