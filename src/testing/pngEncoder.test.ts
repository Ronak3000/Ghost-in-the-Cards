import { describe, expect, it } from 'vitest';
import { crc32, encodeGrayPng } from './pngEncoder';

/** zlib stream made of one stored block, so the test needs no compressor. */
function storedDeflate(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(2 + 5 + data.length + 4);
  out.set([0x78, 0x01, 0x01, data.length & 255, data.length >> 8, ~data.length & 255, (~data.length >> 8) & 255]);
  out.set(data, 7);
  let a = 1;
  let b = 0;
  for (const v of data) {
    a = (a + v) % 65521;
    b = (b + a) % 65521;
  }
  new DataView(out.buffer).setUint32(7 + data.length, ((b << 16) | a) >>> 0);
  return out;
}

describe('pngEncoder', () => {
  it('computes the standard CRC-32 check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('writes the PNG signature, IHDR, and IEND for a 2 x 2 gray image', () => {
    const data = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 10, 10, 10, 255, 20, 20, 20, 255]);
    const png = encodeGrayPng({ width: 2, height: 2, data }, storedDeflate);
    expect(Array.from(png.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const view = new DataView(png.buffer, png.byteOffset);
    expect(view.getUint32(16)).toBe(2);
    expect(view.getUint32(20)).toBe(2);
    expect(png[24]).toBe(8);
    expect(png[25]).toBe(0);
    expect(String.fromCharCode(...png.subarray(png.length - 8, png.length - 4))).toBe('IEND');
  });

  it('rejects a buffer whose size does not match', () => {
    expect(() => encodeGrayPng({ width: 2, height: 2, data: new Uint8ClampedArray(4) }, storedDeflate)).toThrow(RangeError);
  });
});
