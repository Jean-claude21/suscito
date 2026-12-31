import { createECDH, hkdfSync } from 'node:crypto';

/** What says the notices are ours. `open` is given to the browsers. */
export interface PushKeys {
  open: string;
  secret: string;
}
/** Always the same from the same secret, so there is not one more to keep. */
export function keysFrom(secret: string): PushKeys {
  const bytes = Buffer.from(secret, 'base64');
  if (bytes.length < 32) throw new Error('the secret is too short');
  const curve = createECDH('prime256v1');
  const own = Buffer.from(hkdfSync('sha256', bytes, '', 'kete push 1', 32));
  curve.setPrivateKey(own);
  return { open: curve.getPublicKey('base64url'), secret: own.toString('base64url') };
}
