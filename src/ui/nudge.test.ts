import { describe, expect, it } from 'vitest';
import { originalPoint, originalSize } from '../types';
import { LOUPE_SIZE, loupePosition, nudgePoint, nudgeStep, photoNudgeStep } from './nudge';

const size = originalSize(4000, 3000);

describe('nudgePoint', () => {
  it('moves 1 px, or 10 with Shift, without rounding', () => {
    const p = originalPoint(100.25, 200.5);
    expect(nudgePoint(p, 'ArrowRight', nudgeStep(false), size)).toEqual(originalPoint(101.25, 200.5));
    expect(nudgePoint(p, 'ArrowUp', nudgeStep(true), size)).toEqual(originalPoint(100.25, 190.5));
  });

  it('clamps to the photo bounds', () => {
    expect(nudgePoint(originalPoint(0.5, 0), 'ArrowLeft', 10, size)).toEqual(originalPoint(0, 0));
    expect(nudgePoint(originalPoint(3995, 3000), 'ArrowDown', 10, size)).toEqual(originalPoint(3995, 3000));
    expect(nudgePoint(originalPoint(3995, 10), 'ArrowRight', 10, size)).toEqual(originalPoint(4000, 10));
  });

  it('ignores non-arrow keys', () => {
    expect(nudgePoint(originalPoint(1, 1), 'a', 1, size)).toBeNull();
  });
});

describe('photoNudgeStep', () => {
  it('scales with the photo: 1 px up to 1999 px, 4 px at 4000 px, Shift is 10 times', () => {
    expect(photoNudgeStep(originalSize(1200, 1200), false)).toBe(1);
    expect(photoNudgeStep(originalSize(1200, 1200), true)).toBe(10);
    expect(photoNudgeStep(originalSize(4000, 3000), false)).toBe(4);
    expect(photoNudgeStep(originalSize(4000, 3000), true)).toBe(40);
    expect(photoNudgeStep(originalSize(300, 200), false)).toBe(1);
  });
});

describe('loupePosition', () => {
  const c = { width: 800, height: 600 };
  it('sits above the pointer when there is room', () => {
    const pos = loupePosition({ x: 400, y: 400 }, c);
    expect(pos.top + LOUPE_SIZE).toBeLessThan(400);
  });
  it('moves beside the pointer near the top and stays inside the container', () => {
    const pos = loupePosition({ x: 790, y: 10 }, c);
    expect(pos.left).toBeGreaterThanOrEqual(0);
    expect(pos.left + LOUPE_SIZE).toBeLessThanOrEqual(c.width);
    expect(pos.left + LOUPE_SIZE).toBeLessThan(790);
  });
});
