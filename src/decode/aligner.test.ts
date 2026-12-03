import { describe, expect, it } from 'vitest';
import { AlignmentError, computeMapping } from './aligner';
import { rescaleMapping } from '../image/scale';
import { cardPoint, originalPoint } from '../types';
import type { OriginalPoint, Quad, ScaleFactor, WorkingPoint } from '../types';

const quad = (...c: number[]) =>
  [originalPoint(c[0]!, c[1]!), originalPoint(c[2]!, c[3]!), originalPoint(c[4]!, c[5]!), originalPoint(c[6]!, c[7]!)] as Quad<OriginalPoint>;

describe('computeMapping', () => {
  const tilted = quad(100, 80, 900, 120, 860, 940, 60, 880);

  it('maps unit-square corners onto the supplied corners', () => {
    const m = computeMapping(tilted);
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
      const p = m.toImage(cardPoint(u!, v!));
      expect(p.x).toBeCloseTo(tilted[i]!.x, 6);
      expect(p.y).toBeCloseTo(tilted[i]!.y, 6);
    });
  });

  it('toCard inverts toImage', () => {
    const m = computeMapping(tilted);
    const c = m.toCard(m.toImage(cardPoint(0.3, 0.7)));
    expect(c.x).toBeCloseTo(0.3, 9);
    expect(c.y).toBeCloseTo(0.7, 9);
  });

  it('throws AlignmentError for collinear corners', () => {
    expect(() => computeMapping(quad(0, 0, 10, 10, 20, 20, 30, 30))).toThrow(AlignmentError);
    expect(() => computeMapping(quad(5, 5, 5, 5, 5, 5, 5, 5))).toThrow(AlignmentError);
  });

  it('rescaleMapping equals the mapping computed from original-space corners', () => {
    const s = { scaleX: 0.5, scaleY: 0.25 } as ScaleFactor;
    const working = quad(50, 20, 450, 30, 430, 235, 30, 220) as unknown as Quad<WorkingPoint>;
    const orig = computeMapping(
      working.map((p) => originalPoint(p.x / s.scaleX, p.y / s.scaleY)) as Quad<OriginalPoint>,
    );
    const re = rescaleMapping(computeMapping(working), s);
    const a = orig.toImage(cardPoint(0.4, 0.6));
    const b = re.toImage(cardPoint(0.4, 0.6));
    expect(b.x).toBeCloseTo(a.x, 6);
    expect(b.y).toBeCloseTo(a.y, 6);
    const back = re.toCard(b);
    expect(back.x).toBeCloseTo(0.4, 9);
    expect(back.y).toBeCloseTo(0.6, 9);
  });
});
