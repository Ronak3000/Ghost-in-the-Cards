import { describe, expect, it } from 'vitest';
import { checkGeometry } from './cornerValidation';
import { originalPoint, originalSize } from '../types';
import type { OriginalPoint, Quad } from '../types';

const quad = (...c: number[]) =>
  [originalPoint(c[0]!, c[1]!), originalPoint(c[2]!, c[3]!), originalPoint(c[4]!, c[5]!), originalPoint(c[6]!, c[7]!)] as Quad<OriginalPoint>;
const photo = originalSize(1000, 800);

describe('checkGeometry', () => {
  it('accepts an axis-aligned quad and a card rotated 30 degrees', () => {
    expect(checkGeometry(quad(100, 100, 700, 100, 700, 700, 100, 700), photo)).toBeNull();
    const a = (30 * Math.PI) / 180;
    const rot = (x: number, y: number): [number, number] => [
      400 + (x - 400) * Math.cos(a) - (y - 400) * Math.sin(a),
      400 + (x - 400) * Math.sin(a) + (y - 400) * Math.cos(a),
    ];
    const pts = [rot(150, 150), rot(650, 150), rot(650, 650), rot(150, 650)].flat();
    expect(checkGeometry(quad(...pts), photo)).toBeNull();
  });

  it('rejects a duplicate tap, including a point within 2 percent of the shorter side', () => {
    expect(checkGeometry(quad(100, 100, 100, 100, 700, 700, 100, 700), photo)).toBe('duplicate_corners');
    // 11 px apart, limit is 0.02 * 800 = 16 px
    expect(checkGeometry(quad(100, 100, 700, 100, 700, 700, 110, 105), photo)).toBe('duplicate_corners');
  });

  it('rejects three nearly collinear corners', () => {
    expect(checkGeometry(quad(100, 100, 400, 102, 700, 100, 100, 700), photo)).toBe('nearly_collinear_corners');
  });

  it('rejects a crossed selection (TR and BR swapped)', () => {
    expect(checkGeometry(quad(100, 100, 700, 700, 700, 100, 100, 700), photo)).toBe('crossed_corners');
  });

  it('rejects a counter-clockwise (out of order) selection', () => {
    expect(checkGeometry(quad(100, 100, 100, 700, 700, 700, 700, 100), photo)).toBe('out_of_order_corners');
  });

  it('reports the first failing check in precedence order', () => {
    // duplicate and crossed at once: duplicate wins
    expect(checkGeometry(quad(100, 100, 700, 700, 700, 700, 100, 700), photo)).toBe('duplicate_corners');
  });
});
