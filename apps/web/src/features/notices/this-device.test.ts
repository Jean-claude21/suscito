import { expect, test } from 'vitest';
import { nameOf } from './this-device.ts';

test('a device is called as a person calls it', () => {
  const mozilla = 'Mozilla/5.0';
  expect(nameOf(`${mozilla} (Windows NT 10.0) Chrome/140.0 Safari/537.36 Edg/140.0`)).toBe(
    'Edge, Windows',
  );
  expect(nameOf(`${mozilla} (Linux; Android 15) Chrome/140.0 Mobile Safari/537.36`)).toBe(
    'Chrome, Android',
  );
  expect(nameOf(`${mozilla} (iPhone; CPU iPhone OS 18_0) Version/18.0 Mobile Safari/604.1`)).toBe(
    'Safari, iPhone',
  );
  expect(nameOf('')).toBe('');
});
