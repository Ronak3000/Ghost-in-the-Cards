// Unit tests for the scanner-case photo variants (task 10.15): the transformed truth must still sit on the
// transformed pixels, lighting and painted marks must change exactly what they claim to change.

import { describe, expect, it } from 'vitest';
import { CARD_LAYOUT, SCAN_AREA_SIDE_MM, type ChoiceIndex, type CornerName } from '../card/cardLayout';
import { inflate, readDemoFile } from './nodeFiles';
import {
  answerGridCardCorners,
  answerGridCorners,
  cardToPhoto,
  CORNER_ORDER,
  cropPhoto,
  embedPhoto,
  insetChoice,
  invertSimilarity,
  mapPoint,
  paintInCard,
  quarterTurnClockwise,
  relight,
  rotatePhoto,
  scalePhoto,
  truthHomography,
  type Photo,
  type PhotoTruth,
  type XY,
} from './photoVariants';
import { decodePng } from './pngDecoder';

function bundledPhoto(stem: 'sample-card' | 'corrected-card'): Photo {
  const pixels = decodePng(readDemoFile(`${stem}.png`), inflate);
  const t = JSON.parse(new TextDecoder().decode(readDemoFile(`${stem}.truth.json`))) as PhotoTruth;
  return { pixels, truth: { width: t.width, height: t.height, corners: t.corners, choiceCenters: t.choiceCenters, choiceWidths: t.choiceWidths } };
}

const sample = bundledPhoto('sample-card');

function lumaAt(photo: Photo, p: XY): number {
  const x = Math.floor(p.x);
  const y = Math.floor(p.y);
  return photo.pixels.data[(y * photo.pixels.width + x) * 4]!;
}

/** Mean luma of the 5 x 5 block around `p` (pencil shading has small paper gaps, so one pixel is not enough). */
function blockLuma(photo: Photo, p: XY): number {
  let sum = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) sum += lumaAt(photo, { x: p.x + dx, y: p.y + dy });
  return sum / 25;
}

function center(r: { x: number; y: number; width: number; height: number }): XY {
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}

/** The pixels under the transformed truth: marker centers are ink, row 1 Forward is pencil, row 5 Turn_Left is paper. */
function expectTruthOnPixels(photo: Photo): void {
  const h = truthHomography(photo.truth);
  for (const name of CORNER_ORDER) {
    expect(blockLuma(photo, cardToPhoto(h, center(CARD_LAYOUT.cornerMarkerRegion(name as CornerName)))), name).toBeLessThan(40);
  }
  const pencil = blockLuma(photo, cardToPhoto(h, center(CARD_LAYOUT.choiceRegion(0, 0))));
  const paper = blockLuma(photo, cardToPhoto(h, center(CARD_LAYOUT.choiceRegion(4, 1))));
  expect(pencil).toBeLessThan(140);
  expect(paper).toBeGreaterThan(170);
}

describe('photoVariants: geometry', () => {
  it('inverts a similarity exactly enough to round-trip points', () => {
    const t = { a: 0.8, b: -1.3, tx: 12.5, ty: -40 };
    const p = { x: 317.25, y: -88.5 };
    const q = mapPoint(invertSimilarity(t), mapPoint(t, p));
    expect(q.x).toBeCloseTo(p.x, 9);
    expect(q.y).toBeCloseTo(p.y, 9);
  });

  it('the unchanged truth matches its own pixels (control)', () => {
    expectTruthOnPixels(sample);
  });

  it.each([
    ['downscale to 400 px', (p: Photo) => scalePhoto(p, 1 / 3), 1 / 3],
    ['2.5x in a 4032 x 3024 frame', (p: Photo) => embedPhoto(p, { width: 4032, height: 3024, scale: 2.5, offsetX: 900, offsetY: 10 }), 2.5],
    ['rotation by 30 degrees', (p: Photo) => rotatePhoto(p, 30), 1],
    ['quarter turn', (p: Photo) => quarterTurnClockwise(p), 1],
    ['crop', (p: Photo) => cropPhoto(p, { x: 100, y: 50, width: 1050, height: 1100 }), 1],
  ] as const)('keeps the transformed truth on the transformed pixels: %s', (_name, transform, scale) => {
    const v = transform(sample);
    expect(v.truth.width).toBe(v.pixels.width);
    expect(v.truth.height).toBe(v.pixels.height);
    expectTruthOnPixels(v);
    // Widths scale by the transform's scale; centers keep their spacing ratio.
    expect(v.truth.choiceWidths[2]![1]!).toBeCloseTo(sample.truth.choiceWidths[2]![1]! * scale, 9);
    const before = Math.hypot(sample.truth.choiceCenters[0]![0]!.x - sample.truth.choiceCenters[5]![3]!.x, sample.truth.choiceCenters[0]![0]!.y - sample.truth.choiceCenters[5]![3]!.y);
    const after = Math.hypot(v.truth.choiceCenters[0]![0]!.x - v.truth.choiceCenters[5]![3]!.x, v.truth.choiceCenters[0]![0]!.y - v.truth.choiceCenters[5]![3]!.y);
    expect(after).toBeCloseTo(before * scale, 6);
  });

  it('rotation expands the canvas and fills the exposed corners with desk gray', () => {
    const v = rotatePhoto(sample, 30);
    expect(v.pixels.width).toBe(Math.ceil(1200 * (Math.cos(Math.PI / 6) + Math.sin(Math.PI / 6))));
    expect(lumaAt(v, { x: 2, y: 2 })).toBe(200);
  });
});

describe('photoVariants: lighting and marks', () => {
  it('relight multiplies values by the exposure and the clamped linear gradient, and moves no point', () => {
    const v = relight(sample, { exposure: 0.5, gradient: { amount: 0.4, from: { x: 0, y: 0 }, to: { x: 1200, y: 0 } } });
    expect(v.truth).toBe(sample.truth);
    // Pixel centers: t = 0.5 / 1200 at the left edge and 1199.5 / 1200 at the right edge. Output is the rounded product.
    for (const [x, t] of [[0.5, 0.5 / 1200], [1199.5, 1199.5 / 1200]] as const) {
      const p = { x, y: 5.5 };
      expect(Math.abs(lumaAt(v, p) - lumaAt(sample, p) * 0.5 * (1 - 0.4 * t))).toBeLessThanOrEqual(0.5 + 1e-6);
    }
  });

  it('paintInCard multiplies exactly the pixels whose centers map inside the region', () => {
    const region = insetChoice(3, 0 as ChoiceIndex, 0.8);
    const v = paintInCard(sample, region, 0.8);
    const h = truthHomography(sample.truth);
    let changed = 0;
    for (let y = 0; y < 1200; y++) {
      for (let x = 0; x < 1200; x++) {
        const i = (y * 1200 + x) * 4;
        const before = sample.pixels.data[i]!;
        const after = v.pixels.data[i]!;
        if (after === before) continue;
        changed++;
        expect(after).toBe(Math.round(before * 0.8));
      }
    }
    // The region is 26.4 x 10.4 mm; at about 5.3 px per mm that is roughly 7,700 pixels.
    expect(changed).toBeGreaterThan(5000);
    expect(changed).toBeLessThan(10000);
    const c = cardToPhoto(h, center(region));
    expect(lumaAt(v, c)).toBe(Math.round(lumaAt(sample, c) * 0.8));
  });

  it('answerGridCorners maps the Answer_Grid corners through the truth homography, with offsets in card millimetres', () => {
    const h = truthHomography(sample.truth);
    const exact = answerGridCorners(sample.truth);
    answerGridCardCorners().forEach((p, i) => {
      const q = cardToPhoto(h, p);
      expect(exact[i]!.x).toBeCloseTo(q.x, 9);
      expect(exact[i]!.y).toBeCloseTo(q.y, 9);
    });
    expect(answerGridCardCorners()[0]).toEqual({ x: CARD_LAYOUT.choiceRegion(0, 0).x, y: CARD_LAYOUT.choiceRegion(0, 0).y });
    // A 1 mm offset moves the tap by about 1/170 of the card side.
    const moved = answerGridCorners(sample.truth, [{ x: 1, y: 0 }]);
    const side = Math.hypot(sample.truth.corners[1]!.x - sample.truth.corners[0]!.x, sample.truth.corners[1]!.y - sample.truth.corners[0]!.y);
    const d = Math.hypot(moved[0]!.x - exact[0]!.x, moved[0]!.y - exact[0]!.y);
    expect(d / (side / SCAN_AREA_SIDE_MM)).toBeGreaterThan(0.85);
    expect(d / (side / SCAN_AREA_SIDE_MM)).toBeLessThan(1.15);
  });
});
