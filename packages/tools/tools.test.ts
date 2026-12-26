import { describe, expect, test } from 'vitest';
import { createSeal, isPublic, publicFetch } from './index.ts';

describe('the world only', () => {
  test.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    'fe80::1',
    'fd00::1',
    '::ffff:127.0.0.1',
    '64:ff9b::7f00:1',
    '2002:7f00:1::',
    'not an address',
  ])('%s is not of the world', (address) => expect(isPublic(address)).toBe(false));
  test.each(['1.1.1.1', '172.32.0.1', '2606:4700:4700::1111'])('%s is', (address) =>
    expect(isPublic(address)).toBe(true),
  );
  test.each([
    'http://example.org/mcp',
    'https://127.0.0.1/mcp',
    'https://[::1]/mcp',
    'https://2130706433/mcp',
    'https://user:word@example.org/mcp',
    // A name that leads inside.
    'https://localhost/mcp',
  ])('%s is refused', async (url) => {
    await expect(publicFetch()(url)).rejects.toMatchObject({ code: 'address_refused' });
  });
});

describe('sealed', () => {
  const seal = createSeal(Buffer.alloc(32, 'a').toString('base64'));
  test('opens for the same thing only, with the same key only', () => {
    const closed = seal.close('a secret', 'one');
    expect(closed).not.toContain('secret');
    expect(seal.close('a secret', 'one')).not.toBe(closed);
    expect(seal.open(closed, 'one')).toBe('a secret');
    expect(() => seal.open(closed, 'two')).toThrow();
    const other = createSeal(Buffer.alloc(32, 'b').toString('base64'));
    expect(() => other.open(closed, 'one')).toThrow();
    expect(() => createSeal('short')).toThrow();
  });
});
