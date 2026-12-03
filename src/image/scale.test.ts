import { describe, expect, it } from 'vitest';
import {
  MAX_WORKING_DIMENSION,
  computeScaleFactor,
  prepareImage,
  toOriginal,
  toWorking,
  workingSizeFor,
} from './scale';
import { originalPoint, originalSize } from '../types';

function solid(w: number, h: number, v: number) {
  const data = new Uint8ClampedArray(w * h * 4).fill(v);
  return { width: w, height: h, data };
}

describe('scale', () => {
  it('does not upscale and caps the longest side at 1600', () => {
    expect(workingSizeFor(originalSize(800, 600))).toEqual({ width: 800, height: 600 });
    expect(workingSizeFor(originalSize(4000, 3000))).toEqual({ width: MAX_WORKING_DIMENSION, height: 1200 });
  });

  it('computes per-axis factors from the actual rounded sizes', () => {
    const o = originalSize(3001, 1999);
    const w = workingSizeFor(o);
    const s = computeScaleFactor(o, w);
    expect(s.scaleX).toBe(w.width / 3001);
    expect(s.scaleY).toBe(w.height / 1999);
  });

  it('round-trips a point within floating-point error', () => {
    const o = originalSize(4000, 3000);
    const s = computeScaleFactor(o, workingSizeFor(o));
    const p = originalPoint(1234.5, 987.25);
    const back = toOriginal(toWorking(p, s), s);
    expect(Math.abs(back.x - p.x)).toBeLessThan(1e-9);
    expect(Math.abs(back.y - p.y)).toBeLessThan(1e-9);
  });

  it('keeps original pixels when no downscale is needed', () => {
    const src = solid(10, 8, 200);
    const img = prepareImage(src);
    expect(img.working.data).toBe(src.data);
    expect(img.scale.scaleX).toBe(1);
  });

  it('downsamples a large image and preserves a uniform colour', () => {
    const src = solid(3200, 1601, 77);
    const img = prepareImage(src);
    expect(img.working.width).toBe(1600);
    expect(img.working.height).toBe(Math.round(1601 / 2));
    expect(img.working.data.length).toBe(img.working.width * img.working.height * 4);
    expect(img.working.data.every((v) => v === 77)).toBe(true);
    expect(src.data.every((v) => v === 77)).toBe(true);
  });
});
