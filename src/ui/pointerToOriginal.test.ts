import { describe, expect, it } from 'vitest';
import { originalSize } from '../types';
import { pointerToOriginal } from './pointerToOriginal';

// Container at page offset (20, 100), 360 x 400 CSS px; photo 4000 x 3000 -> scale 0.09, box 360 x 270,
// 65 px top and bottom margins.
const container = { left: 20, top: 100, width: 360, height: 400 };
const photo = originalSize(4000, 3000);

describe('pointerToOriginal', () => {
  it('maps the box center to the photo center', () => {
    const p = pointerToOriginal({ x: 20 + 180, y: 100 + 65 + 135 }, container, photo);
    expect(p?.x).toBeCloseTo(2000, 6);
    expect(p?.y).toBeCloseTo(1500, 6);
  });

  it('maps the box corners to the photo corners', () => {
    const tl = pointerToOriginal({ x: 20, y: 165 }, container, photo);
    const br = pointerToOriginal({ x: 380, y: 435 }, container, photo);
    expect(tl).toMatchObject({ x: 0, y: 0 });
    expect(br).toMatchObject({ x: 4000, y: 3000 });
  });

  it('returns null in the letterbox margins', () => {
    expect(pointerToOriginal({ x: 200, y: 130 }, container, photo)).toBeNull();
    expect(pointerToOriginal({ x: 200, y: 470 }, container, photo)).toBeNull();
  });

  it('returns null in a pillarbox margin', () => {
    const tall = { left: 0, top: 0, width: 400, height: 200 };
    expect(pointerToOriginal({ x: 10, y: 100 }, tall, originalSize(100, 200))).toBeNull();
  });

  it('accepts a point on the box edge and clamps to the photo bounds', () => {
    const p = pointerToOriginal({ x: 380, y: 300 }, container, photo);
    expect(p).not.toBeNull();
    expect(p?.x).toBe(4000);
  });
});
