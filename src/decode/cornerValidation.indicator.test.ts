import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CARD_LAYOUT } from '../card/cardLayout';
import * as sampling from '../image/sampling';
import { prepareImage } from '../image/scale';
import { blankPattern, renderCard } from '../testing/cardRenderer';
import { originalPoint, type OriginalPoint, type PreparedImage, type Quad } from '../types';
import { validateCorners } from './cornerValidation';

vi.mock('../image/sampling', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../image/sampling')>();
  return { ...actual, darkFractionInQuad: vi.fn(actual.darkFractionInQuad) };
});

const spy = vi.mocked(sampling.darkFractionInQuad);

/** Clockwise tap sequence that starts at card corner `start` (0 = printed top-left). */
function tapsFrom(corners: Quad<OriginalPoint>, start: number): Quad<OriginalPoint> {
  return [0, 1, 2, 3].map((i) => corners[(start + i) % 4]!) as Quad<OriginalPoint>;
}

beforeEach(() => {
  spy.mockClear();
});

describe('validateCorners: Top_Indicator check', () => {
  for (const quarterTurns of [0, 1, 2, 3]) {
    const card = renderCard(blankPattern(), { quarterTurns, rotationDeg: 10 });
    const image = prepareImage(card.pixels);

    it(`confirms the correct start on a card turned ${quarterTurns} quarter(s)`, () => {
      expect(validateCorners(image, tapsFrom(card.groundTruthCorners, 0))).toEqual({
        status: 'passed',
        topIndicator: 'confirmed',
      });
    });

    for (const start of [1, 2, 3]) {
      it(`rejects a start at card corner ${start} with the printed top-left as startFrom (turns ${quarterTurns})`, () => {
        const taps = tapsFrom(card.groundTruthCorners, start);
        const result = validateCorners(taps, image);
        const tappedIndex = (4 - start) % 4;
        expect(result).toEqual({
          status: 'rejected',
          reason: 'wrong_start_corner',
          startFrom: { tappedIndex, point: card.groundTruthCorners[0] },
        });
      });
    }
  }

  it('confirms the right start and catches a wrong start under dim, uneven light (Requirement 3.12)', () => {
    // Paper at 0.45 of white, falling a further 40 percent toward the bottom right: 115 down to about 69.
    for (const quarterTurns of [0, 1]) {
      const card = renderCard(blankPattern(), { quarterTurns, rotationDeg: 10, brightnessGradient: 0.4, gradientAngleDeg: 45 });
      const data = card.pixels.data.map((v, i) => (i % 4 === 3 ? v : Math.round(v * 0.45)));
      const image = prepareImage({ ...card.pixels, data });
      expect(validateCorners(tapsFrom(card.groundTruthCorners, 0), image)).toEqual({ status: 'passed', topIndicator: 'confirmed' });
      expect(validateCorners(tapsFrom(card.groundTruthCorners, 1), image)).toEqual({
        status: 'rejected',
        reason: 'wrong_start_corner',
        startFrom: { tappedIndex: 3, point: card.groundTruthCorners[0] },
      });
    }
  });

  it('confirms on a downscaled photo (working pixels differ from original)', () => {
    const card = renderCard(blankPattern(), { scale: 0.5 });
    const image = prepareImage(card.pixels);
    expect(validateCorners(tapsFrom(card.groundTruthCorners, 0), image)).toEqual({
      status: 'passed',
      topIndicator: 'confirmed',
    });
  });

  it('is indeterminate (not a rejection) when the printed bar is absent', () => {
    const card = renderCard(blankPattern());
    // Whiten every pixel whose card position lies in the bar rectangle, so the bar is absent.
    const bar = CARD_LAYOUT.topIndicatorBar();
    const { width, data: src } = card.pixels;
    const data = new Uint8ClampedArray(src);
    for (let y = 0; y < card.pixels.height; y++) {
      for (let x = 0; x < width; x++) {
        const c = card.mapping.toCard(originalPoint(x + 0.5, y + 0.5));
        if (c.x >= bar.x - 0.01 && c.x <= bar.x + bar.width + 0.01 && c.y >= bar.y - 0.01 && c.y <= bar.y + bar.height + 0.01) {
          const i = (y * width + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 255;
        }
      }
    }
    const taps = card.groundTruthCorners;    const stripped = prepareImage({ ...card.pixels, data });
    expect(validateCorners(taps, stripped)).toEqual({ status: 'passed', topIndicator: 'indeterminate' });
  });

  it('is indeterminate on a blank white image', () => {
    const size = 200;
    const data = new Uint8ClampedArray(size * size * 4).fill(255);
    const image = prepareImage({ width: size, height: size, data });
    const taps: Quad<OriginalPoint> = [
      originalPoint(40, 40),
      originalPoint(160, 40),
      originalPoint(160, 160),
      originalPoint(40, 160),
    ];
    expect(validateCorners(taps, image)).toEqual({ status: 'passed', topIndicator: 'indeterminate' });
  });

  it('does not sample pixels when a geometry check fails', () => {
    const card = renderCard(blankPattern());
    const image: PreparedImage = prepareImage(card.pixels);
    const [tl, tr, br, bl] = card.groundTruthCorners;
    // TR and BR swapped: crossed corners.
    const result = validateCorners([tl, br, tr, bl], image);
    expect(result).toEqual({ status: 'rejected', reason: 'crossed_corners' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('samples all four edges when geometry passes', () => {
    const card = renderCard(blankPattern());
    validateCorners(card.groundTruthCorners, prepareImage(card.pixels));
    expect(spy).toHaveBeenCalledTimes(4);
  });
});
