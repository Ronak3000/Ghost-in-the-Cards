import { describe, expect, it } from 'vitest';
import { CARD_LAYOUT } from '../card/cardLayout';
import { darkFractionInQuad, pixelLuminance } from '../image/sampling';
import { cardPoint, type ChoiceClassification, type Quad, type WorkingPoint } from '../types';
import { blankPattern, patternFromChoices, renderCard, type RenderedCard } from './cardRenderer';

const lumaAt = (r: RenderedCard, x: number, y: number): number =>
  pixelLuminance(r.pixels, Math.floor(x), Math.floor(y));

/** Dark fraction inside a Choice region, using the generating mapping (pixels are the photo's own). */
function regionDarkFraction(r: RenderedCard, row: number, choice: 0 | 1 | 2 | 3): number {
  const rect = CARD_LAYOUT.choiceRegion(row, choice);
  const quad = [
    cardPoint(rect.x, rect.y),
    cardPoint(rect.x + rect.width, rect.y),
    cardPoint(rect.x + rect.width, rect.y + rect.height),
    cardPoint(rect.x, rect.y + rect.height),
  ].map((p) => r.mapping.toImage(p)) as unknown as Quad<WorkingPoint>;
  return darkFractionInQuad(r.pixels, quad);
}

const mixed = (): ChoiceClassification[][] => {
  const p = blankPattern();
  p[0]![0] = 'marked';
  p[1]![2] = 'uncertain';
  p[2]![3] = 'marked';
  return p;
};

describe('renderCard', () => {
  it('places ground-truth corners and centers from the generating transform (identity)', () => {
    const r = renderCard(mixed());
    // imageSize 1000, cardFraction 0.55: card spans 225..775.
    const [tl, tr, br, bl] = r.groundTruthCorners;
    expect([tl.x, tl.y]).toEqual([225, 225]);
    expect([tr.x, tr.y]).toEqual([775, 225]);
    expect([br.x, br.y]).toEqual([775, 775]);
    expect([bl.x, bl.y]).toEqual([225, 775]);
    const rect = CARD_LAYOUT.choiceRegion(3, 1);
    expect(r.choiceCenters[3]![1]!.x).toBeCloseTo(225 + (rect.x + rect.width / 2) * 550, 6);
    expect(r.choiceCenters[3]![1]!.y).toBeCloseTo(225 + (rect.y + rect.height / 2) * 550, 6);
  });

  it('paints markers black, paper white, and shading by state', () => {
    const r = renderCard(mixed());
    expect(lumaAt(r, 230, 230)).toBeLessThan(10); // inside top-left marker
    expect(lumaAt(r, 100, 100)).toBeCloseTo(255, 3); // paper outside the card
    const marked = regionDarkFraction(r, 0, 0);
    const uncertain = regionDarkFraction(r, 1, 2);
    const blank = regionDarkFraction(r, 4, 1);
    expect(marked).toBeGreaterThan(0.6);
    expect(uncertain).toBeGreaterThan(0.15);
    expect(uncertain).toBeLessThan(0.5);
    expect(blank).toBe(0);
  });

  it('keeps ground truth consistent under rotation, tilt, quarter turn, and downscale', () => {
    const r = renderCard(patternFromChoices([0, null, 3, null, null, null]), {
      rotationDeg: 20,
      tiltDeg: 20,
      tiltAxisDeg: 35,
      quarterTurns: 1,
      scale: 0.5,
    });
    expect(r.pixels.width).toBe(500);
    const marked = r.choiceCenters[0]![0]!;
    const blank = r.choiceCenters[0]![1]!;
    expect(lumaAt(r, marked.x, marked.y)).toBeLessThan(140);
    expect(lumaAt(r, blank.x, blank.y)).toBeGreaterThan(200);
    // Mapping round trip.
    const back = r.mapping.toCard(r.mapping.toImage(cardPoint(0.3, 0.7)));
    expect(back.x).toBeCloseTo(0.3, 6);
    expect(back.y).toBeCloseTo(0.7, 6);
  });

  it('turns the whole photo clockwise by a quarter turn', () => {
    const r = renderCard(blankPattern(), { quarterTurns: 1 });
    expect(r.groundTruthCorners[0].x).toBeCloseTo(775, 6); // (225, 225) -> (1000 - 225, 225)
    expect(r.groundTruthCorners[0].y).toBeCloseTo(225, 6);
    expect(lumaAt(r, 770, 230)).toBeLessThan(10);
  });

  it('applies a brightness gradient across the paper', () => {
    const r = renderCard(blankPattern(), { brightnessGradient: 0.4 });
    expect(lumaAt(r, 2, 500)).toBeGreaterThan(250);
    expect(lumaAt(r, 997, 500)).toBeLessThan(160);
  });

  it('rejects out-of-range transforms', () => {
    expect(() => renderCard(blankPattern(), { rotationDeg: 31 })).toThrow(RangeError);
    expect(() => renderCard(blankPattern(), { tiltDeg: 26 })).toThrow(RangeError);
    expect(() => renderCard(blankPattern(), { brightnessGradient: 0.41 })).toThrow(RangeError);
  });
});
