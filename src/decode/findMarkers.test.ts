// Unit tests for the detector rules changed in task 10.16 (Requirements 3.3, 3.11, 3.12): rotation-invariant
// square test, no region touching the photo edge, and darkness relative to local paper. Synthetic gray images.
// The bundled-card cases (rotated, dim, cut-off markers) are in scannerCases.test.ts.

import { describe, expect, it } from 'vitest';
import { prepareImage, type RawPixels } from '../image/scale';
import { darkRegions, isMarkerShape, type DarkRegion } from './findMarkers';

const SIZE = 400;

/** A gray image: `paper(x, y)` everywhere, and `ink` (a fraction of the local paper) where `inside(x, y)`. */
function image(inside: (x: number, y: number) => boolean, paper: (x: number, y: number) => number = () => 255, ink = 0): RawPixels {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const p = paper(x + 0.5, y + 0.5);
      const v = Math.round(inside(x + 0.5, y + 0.5) ? p * ink : p);
      data.set([v, v, v, 255], (y * SIZE + x) * 4);
    }
  }
  return { width: SIZE, height: SIZE, data };
}

/** Inside a w x h rectangle centered at (cx, cy) and rotated by `deg`. */
const rotatedRect = (cx: number, cy: number, w: number, h: number, deg: number) => (x: number, y: number): boolean => {
  const r = (deg * Math.PI) / 180;
  const u = (x - cx) * Math.cos(r) + (y - cy) * Math.sin(r);
  const v = -(x - cx) * Math.sin(r) + (y - cy) * Math.cos(r);
  return Math.abs(u) <= w / 2 && Math.abs(v) <= h / 2;
};

function regionsOf(pixels: RawPixels): { regions: DarkRegion[]; cells: number; darkShare: number } {
  const r = darkRegions(prepareImage(pixels));
  return { regions: r.regions, cells: r.width * r.height, darkShare: r.darkShare };
}

describe('darkRegions and isMarkerShape', () => {
  it('accepts a filled square at any rotation, where an axis-aligned fill test failed above about 31 degrees', () => {
    for (const deg of [0, 15, 30, 37, 45, 60]) {
      const { regions, cells } = regionsOf(image(rotatedRect(200, 200, 30, 30, deg)));
      expect(regions, `${deg} degrees`).toHaveLength(1);
      const [square] = regions as [DarkRegion];
      expect(square.elongation, `${deg} degrees`).toBeLessThan(1.1);
      expect(square.solidity, `${deg} degrees`).toBeGreaterThan(0.95);
      expect(isMarkerShape(square, cells), `${deg} degrees`).toBe(true);
    }
  });

  it('rejects a ring (a Choice outline), a 28 x 12 box (a marked Choice), and a bar at any rotation', () => {
    const ring = (x: number, y: number) => rotatedRect(200, 200, 40, 40, 20)(x, y) && !rotatedRect(200, 200, 34, 34, 20)(x, y);
    for (const [name, inside] of [
      ['ring', ring],
      ['box', rotatedRect(200, 200, 56, 24, 35)],
      ['bar', rotatedRect(200, 200, 66, 14, 10)],
    ] as const) {
      const { regions, cells } = regionsOf(image(inside));
      expect(regions, name).toHaveLength(1);
      expect(isMarkerShape(regions[0]!, cells), name).toBe(false);
    }
  });

  it('never accepts a square that touches the photo edge (a cut-off marker, Requirement 3.11)', () => {
    const { regions, cells } = regionsOf(image((x, y) => x < 20 && y > 100 && y < 130));
    expect(regions).toHaveLength(1);
    expect(regions[0]!.touchesEdge).toBe(true);
    expect(isMarkerShape(regions[0]!, cells)).toBe(false);
    const inside = regionsOf(image((x, y) => x > 2 && x < 32 && y > 100 && y < 130));
    expect(inside.regions[0]!.touchesEdge).toBe(false);
    expect(isMarkerShape(inside.regions[0]!, inside.cells)).toBe(true);
  });

  it('keeps paper light and markers separate under dim, uneven light (paper from 115 down to 69, Requirement 3.12)', () => {
    // 0.45 exposure and a 40 percent fall-off toward the lower right, with the four squares in the four corners.
    const paper = (x: number, y: number) => 255 * 0.45 * (1 - 0.4 * Math.min(1, (x + y) / (2 * SIZE)));
    const squares = [
      [60, 60],
      [340, 60],
      [340, 340],
      [60, 340],
    ].map(([cx, cy]) => rotatedRect(cx!, cy!, 24, 24, 0));
    const { regions, cells, darkShare } = regionsOf(image((x, y) => squares.some((s) => s(x, y)), paper));
    expect(darkShare).toBeLessThan(0.02); // the ink share is 4 x 24 x 24 / 400^2 = 0.0144
    expect(regions.filter((r) => isMarkerShape(r, cells))).toHaveLength(4);
  });
});
