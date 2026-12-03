import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkGeometry } from '../decode/cornerValidation';
import { cardImageArbitrary, cornerQuadArbitrary, rowPatternArbitrary } from './arbitraries';

const SMOKE = { numRuns: 5, seed: 1 };

describe('arbitraries (smoke)', () => {
  it('rowPatternArbitrary makes 6 rows of 4 states', () => {
    fc.assert(
      fc.property(rowPatternArbitrary(), (p) => p.length === 6 && p.every((r) => r.length === 4)),
      SMOKE,
    );
  });

  it('cardImageArbitrary renders a modest square photo with ground truth', () => {
    fc.assert(
      fc.property(cardImageArbitrary(), (c) => {
        expect(c.pixels.width).toBeLessThanOrEqual(200);
        expect(c.pixels.data.length).toBe(c.pixels.width * c.pixels.height * 4);
        expect(c.groundTruthCorners).toHaveLength(4);
        expect(c.choiceCenters).toHaveLength(6);
      }),
      SMOKE,
    );
  });

  it('cardImageArbitrary honors fixed options', () => {
    fc.assert(
      fc.property(cardImageArbitrary({ rotation: 0, tilt: 0, brightnessGradient: 0, quarterTurns: 2, scale: 0.5 }), (c) => {
        expect(c.params).toMatchObject({ rotationDeg: 0, tiltDeg: 0, brightnessGradient: 0, quarterTurns: 2, scale: 0.5 });
        expect(c.pixels.width).toBe(100);
      }),
      SMOKE,
    );
  });

  it('cornerQuadArbitrary makes valid quads by default', () => {
    fc.assert(
      fc.property(cornerQuadArbitrary(), (q) => checkGeometry(q.corners, q.photoSize) === null && q.expectedReason === null),
      SMOKE,
    );
  });

  it('cornerQuadArbitrary forced defects are rejected with the first reason by precedence', () => {
    const flags = fc.record({
      forceDuplicate: fc.boolean(),
      forceCollinear: fc.boolean(),
      forceCrossed: fc.boolean(),
      forceOutOfOrder: fc.boolean(),
      forceWrongStart: fc.boolean(),
    });
    fc.assert(
      fc.property(
        flags.chain((f) => cornerQuadArbitrary(f)),
        (q) => checkGeometry(q.corners, q.photoSize) === q.expectedReason,
      ),
      { numRuns: 60, seed: 1 },
    );
  });
});
