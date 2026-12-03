// Minimal PNG decoder for tests that read the real bundled demo files. Pure TypeScript, no dependency.
//
// Supports non-interlaced 8-bit grayscale (0), RGB (2), and RGBA (6) with filter types 0 to 4. The zlib
// inflater is injected so this module needs no Node types: tests pass Node's `zlib.inflateSync`.

import type { RawPixels } from '../image/scale';

export type Inflate = (data: Uint8Array) => Uint8Array;

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Decodes a PNG into RGBA pixels. Throws a plain Error for anything outside the supported subset. */
export function decodePng(bytes: Uint8Array, inflate: Inflate): RawPixels {
  for (let i = 0; i < 8; i++) if (bytes[i] !== SIGNATURE[i]) throw new Error('not a PNG file');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let width = 0;
  let height = 0;
  let colorType = -1;
  const idat: Uint8Array[] = [];
  let pos = 8;
  while (pos + 8 <= bytes.length) {
    const length = view.getUint32(pos);
    const type = String.fromCharCode(bytes[pos + 4]!, bytes[pos + 5]!, bytes[pos + 6]!, bytes[pos + 7]!);
    const data = bytes.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') {
      width = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0);
      height = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(4);
      if (data[8] !== 8) throw new Error('only 8-bit PNGs are supported');
      colorType = data[9]!;
      if (data[12] !== 0) throw new Error('interlaced PNGs are not supported');
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + length;
  }

  const channels = colorType === 0 ? 1 : colorType === 2 ? 3 : colorType === 6 ? 4 : 0;
  if (channels === 0 || width < 1 || height < 1) throw new Error('unsupported PNG color type');

  const joined = new Uint8Array(idat.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of idat) {
    joined.set(p, o);
    o += p.length;
  }
  const raw = inflate(joined);
  const stride = width * channels;
  if (raw.length !== height * (stride + 1)) throw new Error('PNG data size does not match its header');

  const prev = new Uint8Array(stride);
  const cur = new Uint8Array(stride);
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i]!;
      const a = i >= channels ? cur[i - channels]! : 0;
      const b = prev[i]!;
      const c = i >= channels ? prev[i - channels]! : 0;
      let v: number;
      switch (filter) {
        case 0:
          v = x;
          break;
        case 1:
          v = x + a;
          break;
        case 2:
          v = x + b;
          break;
        case 3:
          v = x + ((a + b) >> 1);
          break;
        case 4: {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
          break;
        }
        default:
          throw new Error(`unsupported PNG filter type ${filter}`);
      }
      cur[i] = v & 0xff;
    }
    for (let px = 0; px < width; px++) {
      const d = (y * width + px) * 4;
      const s = px * channels;
      if (channels === 1) {
        out[d] = out[d + 1] = out[d + 2] = cur[s]!;
        out[d + 3] = 255;
      } else {
        out[d] = cur[s]!;
        out[d + 1] = cur[s + 1]!;
        out[d + 2] = cur[s + 2]!;
        out[d + 3] = channels === 4 ? cur[s + 3]! : 255;
      }
    }
    prev.set(cur);
  }
  return { width, height, data: out };
}
