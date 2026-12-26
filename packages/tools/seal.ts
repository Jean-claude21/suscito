import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export interface Seal {
  close(words: string, about: string): string;
  open(sealed: string, about: string): string;
}

/**
 * Keeps words unreadable without the key (32 bytes, in base 64). `about` is not hidden but bound to
 * them: what was sealed for one thing does not open for another.
 */
export function createSeal(key: string): Seal {
  const bytes = Buffer.from(key, 'base64');
  if (bytes.length !== 32) throw new Error('the key must be 32 bytes, in base 64');
  return {
    close(words, about) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', bytes, iv).setAAD(Buffer.from(about));
      const body = Buffer.concat([cipher.update(words, 'utf8'), cipher.final()]);
      return ['1', iv, cipher.getAuthTag(), body]
        .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
        .join('.');
    },
    open(sealed, about) {
      const [version, iv, tag, body] = sealed.split('.');
      if (version !== '1' || !iv || !tag || !body) throw new Error('not sealed here');
      const cipher = createDecipheriv('aes-256-gcm', bytes, Buffer.from(iv, 'base64url'), {
        authTagLength: 16,
      });
      cipher.setAAD(Buffer.from(about)).setAuthTag(Buffer.from(tag, 'base64url'));
      return cipher.update(body, 'base64url', 'utf8') + cipher.final('utf8');
    },
  };
}
