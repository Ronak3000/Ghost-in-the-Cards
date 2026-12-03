import { describe, expect, it } from 'vitest';
import type { Quad, WorkingPixels, WorkingPoint } from '../types';
import { darkFractionInQuad, isDark, pointInConvexQuad, sampleQuad } from './sampling';

const wp = (x: number, y: number) => ({ x, y }) as WorkingPoint;
const rect = (x0: number, y0: number, x1: number, y1: number): Quad<WorkingPoint> => [
  wp(x0, y0),
  wp(x1, y0),
  wp(x1, y1),
  wp(x0, y1),
];

/** 10x10 image: left half (x < 5) value `ink`, right half value `paper`. */
function halves(ink: number, paper: number): WorkingPixels {
  const data = new Uint8ClampedArray(10 * 10 * 4);
  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 10; x++) {
      const v = x < 5 ? ink : paper;
      data.set([v, v, v, 255], (y * 10 + x) * 4);
    }
  }
  return { width: 10, height: 10, data };
}

describe('sampling', () => {
  it('counts only pixels whose centers are inside the quad', () => {
    const img = halves(0, 255);
    expect(sampleQuad(img, rect(0, 0, 5, 10)).fraction).toBe(1);
    expect(sampleQuad(img, rect(5, 0, 10, 10)).fraction).toBe(0);
    // Columns 4 and 5 only: one dark, one light.
    const s = sampleQuad(img, rect(4, 0, 6, 10));
    expect(s.total).toBe(20);
    expect(s.fraction).toBe(0.5);
  });

  it('excludes a pixel whose center is just outside the quad edge', () => {
    // Quad edge at x = 4.4 leaves column 4 (center 4.5) out.
    expect(sampleQuad(halves(0, 255), rect(0, 0, 4.4, 10)).total).toBe(40);
  });

  it('handles either winding, a rotated quad, and an empty quad', () => {
    const q = rect(0, 0, 5, 10);
    expect(darkFractionInQuad(halves(0, 255), [q[3], q[2], q[1], q[0]])).toBe(1);
    const diamond: Quad<WorkingPoint> = [wp(5, 0), wp(10, 5), wp(5, 10), wp(0, 5)];
    expect(pointInConvexQuad({ x: 5, y: 5 }, diamond)).toBe(true);
    expect(pointInConvexQuad({ x: 9, y: 9 }, diamond)).toBe(false);
    expect(sampleQuad(halves(0, 255), rect(2, 2, 2, 2)).total).toBe(0);
  });

  it('ignores the parts of a quad outside the image', () => {
    expect(sampleQuad(halves(0, 255), rect(-20, -20, 5, 30)).total).toBe(50);
  });

  it('is invariant to a 40 percent dimming when paper luminance is measured', () => {
    const dim = halves(30 * 0.6, 255 * 0.6);
    expect(isDark(153, 153)).toBe(false);
    expect(darkFractionInQuad(dim, rect(0, 0, 5, 10), { paperLuminance: 153 })).toBe(1);
    expect(darkFractionInQuad(dim, rect(5, 0, 10, 10), { paperLuminance: 153 })).toBe(0);
  });
});
