import type { Picture } from './paper.ts';

/** A PNG or a JPEG with its size, read in its first bytes. Anything else is no picture here. */
export function picture(bytes: Uint8Array): Picture | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length > 24 && view.getUint32(0) === 0x89504e47)
    return sized(bytes, view.getUint32(16), view.getUint32(20));
  if (bytes.length < 4 || view.getUint16(0) !== 0xffd8) return undefined;
  for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff;) {
    const kind = bytes[at + 1]!;
    // The piece that says how large it is, whatever the way it was pressed.
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind))
      return sized(bytes, view.getUint16(at + 7), view.getUint16(at + 5));
    at += 2 + view.getUint16(at + 2);
  }
  return undefined;
}
const sized = (bytes: Uint8Array, width: number, height: number) =>
  width && height ? { bytes, width, height } : undefined;
