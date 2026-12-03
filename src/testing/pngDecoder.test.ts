import { describe, expect, it } from 'vitest';
import { decodePng } from './pngDecoder';
import { crc32, encodeGrayPng } from './pngEncoder';
import { deflate, inflate } from './nodeFiles';

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** Builds a PNG whose scanlines use the given filter types (forward-filtering `pixels`, `channels` per pixel). */
function buildPng(width: number, pixels: number[][], colorType: number, channels: number, filters: number[]) {
  const stride = width * channels;
  const raw: number[] = [];
  pixels.forEach((row, y) => {
    const f = filters[y]!;
    raw.push(f);
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? row[i - channels]! : 0;
      const b = y > 0 ? pixels[y - 1]![i]! : 0;
      const c = y > 0 && i >= channels ? pixels[y - 1]![i - channels]! : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]!;
      raw.push((row[i]! - pred) & 0xff);
    }
  });
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, pixels.length);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  const parts = [
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflate(Uint8Array.from(raw))),
    chunk('IEND', new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

describe('decodePng', () => {
  const rgb = [
    [10, 200, 30, 40, 50, 250, 90, 5, 77],
    [12, 190, 35, 200, 60, 1, 0, 255, 128],
    [200, 3, 99, 7, 7, 7, 250, 249, 248],
    [1, 2, 3, 250, 100, 50, 25, 125, 225],
    [255, 255, 255, 0, 0, 0, 128, 64, 32],
  ];

  it('decodes RGB scanlines for every filter type 0 to 4', () => {
    const png = buildPng(3, rgb, 2, 3, [0, 1, 2, 3, 4]);
    const img = decodePng(png, inflate);
    expect([img.width, img.height]).toEqual([3, 5]);
    rgb.forEach((row, y) => {
      for (let x = 0; x < 3; x++) {
        const d = (y * 3 + x) * 4;
        expect([...img.data.subarray(d, d + 4)]).toEqual([row[x * 3], row[x * 3 + 1], row[x * 3 + 2], 255]);
      }
    });
  });

  it('decodes RGBA and grayscale', () => {
    const rgba = [
      [1, 2, 3, 4, 5, 6, 7, 8],
      [9, 10, 11, 12, 200, 100, 50, 25],
    ];
    const a = decodePng(buildPng(2, rgba, 6, 4, [4, 2]), inflate);
    expect([...a.data]).toEqual(rgba.flat());
    const gray = [
      [0, 128, 255],
      [10, 20, 30],
    ];
    const g = decodePng(buildPng(3, gray, 0, 1, [3, 1]), inflate);
    expect([...g.data.subarray(0, 8)]).toEqual([0, 0, 0, 255, 128, 128, 128, 255]);
  });

  it('round-trips the project encoder and rejects non-PNG bytes', () => {
    const data = new Uint8ClampedArray([0, 0, 0, 255, 90, 90, 90, 255, 200, 200, 200, 255, 255, 255, 255, 255]);
    const png = encodeGrayPng({ width: 2, height: 2, data }, deflate);
    expect([...decodePng(png, inflate).data]).toEqual([...data]);
    expect(() => decodePng(Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8, 9), inflate)).toThrow();
  });
});
