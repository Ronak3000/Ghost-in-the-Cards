// fast-check generators shared by the property tests. Interpreter generators are added in task 14.

import fc from 'fast-check';
import { originalPoint, originalSize, type ChoiceClassification, type OriginalPoint, type OriginalSize, type Quad } from '../types';
import type { GeometryRejection } from '../decode/cornerValidation';
import {
  MAX_BRIGHTNESS_GRADIENT,
  MAX_ROTATION_DEG,
  MAX_TILT_DEG,
  renderCard,
  type MarkPattern,
  type RenderedCard,
} from './cardRenderer';

/** A fixed value, or an inclusive range to draw from. */
export type NumberOption = number | { min: number; max: number };

function numberArb(option: NumberOption): fc.Arbitrary<number> {
  if (typeof option === 'number') return fc.constant(option);
  return fc.double({ min: option.min, max: option.max, noNaN: true, noDefaultInfinity: true }).map((v) => (Object.is(v, -0) ? 0 : v));
}

/** One row of four Choice states. Blank is the most common, as on a real card. */
function rowArbitrary(): fc.Arbitrary<ChoiceClassification[]> {
  const state = fc.constantFrom<ChoiceClassification>('blank', 'blank', 'marked', 'uncertain');
  return fc.tuple(state, state, state, state).map((t) => [...t]);
}

/** Six rows of four marked, blank, or uncertain Choices, in CHOICE_ORDER. Covers every combination. */
export function rowPatternArbitrary(): fc.Arbitrary<ChoiceClassification[][]> {
  return fc.array(rowArbitrary(), { minLength: 6, maxLength: 6 });
}

export interface CardImageOptions {
  /** In-plane rotation, degrees. Default: range +-30. */
  rotation?: NumberOption;
  /** Perspective tilt, degrees. Default: range +-25. */
  tilt?: NumberOption;
  /** Brightness fall-off 0..0.4. Default: range 0..0.4. */
  brightnessGradient?: NumberOption;
  /** Whole-photo clockwise quarter turns. Default: 0..3. A number fixes it. */
  quarterTurns?: number;
  /** Downscale factor in (0, 1]. Default: range 0.5..1. */
  scale?: NumberOption;
  /** Mark pattern source. Default: `rowPatternArbitrary()`. */
  pattern?: fc.Arbitrary<MarkPattern>;
  /** Side of the full-resolution photo before downscale. Default 200, to keep property tests fast. */
  imageSize?: number;
}

export interface GeneratedCardImage extends RenderedCard {
  pattern: MarkPattern;
  params: {
    rotationDeg: number;
    tiltDeg: number;
    tiltAxisDeg: number;
    brightnessGradient: number;
    gradientAngleDeg: number;
    quarterTurns: number;
    scale: number;
  };
}

/** Renders a synthetic card photo with exact ground truth (corners and Choice centers in original pixels). */
export function cardImageArbitrary(options: CardImageOptions = {}): fc.Arbitrary<GeneratedCardImage> {
  const imageSize = options.imageSize ?? 200;
  return fc
    .record({
      pattern: (options.pattern ?? rowPatternArbitrary()) as fc.Arbitrary<MarkPattern>,
      rotationDeg: numberArb(options.rotation ?? { min: -MAX_ROTATION_DEG, max: MAX_ROTATION_DEG }),
      tiltDeg: numberArb(options.tilt ?? { min: -MAX_TILT_DEG, max: MAX_TILT_DEG }),
      tiltAxisDeg: numberArb({ min: -90, max: 90 }),
      brightnessGradient: numberArb(options.brightnessGradient ?? { min: 0, max: MAX_BRIGHTNESS_GRADIENT }),
      gradientAngleDeg: numberArb({ min: 0, max: 360 }),
      quarterTurns: options.quarterTurns === undefined ? fc.integer({ min: 0, max: 3 }) : fc.constant(options.quarterTurns),
      scale: numberArb(options.scale ?? { min: 0.5, max: 1 }),
    })
    .map(({ pattern, ...params }) => {
      const rendered = renderCard(pattern, { ...params, imageSize, supersample: 1 });
      return { ...rendered, pattern, params };
    });
}

export interface CornerQuadOptions {
  forceDuplicate?: boolean;
  forceCollinear?: boolean;
  forceCrossed?: boolean;
  forceOutOfOrder?: boolean;
  /** Cyclically shifts the labels by 1 to 3 places. The geometry stays valid; a Top_Indicator check must catch it. */
  forceWrongStart?: boolean;
  /** Photo size the quad lives in. Default 1000 x 800. */
  photoSize?: OriginalSize;
  /** Correctly labeled corners to perturb (for example a generated card's ground truth). Default: a jittered upright quad. */
  base?: Quad<OriginalPoint>;
}

export interface GeneratedCornerQuad {
  corners: Quad<OriginalPoint>;
  photoSize: OriginalSize;
  /** Reasons deliberately injected, in Requirement 4.14 precedence order. */
  forced: GeometryRejection[];
  /** First reason Corner_Validation must report, or null when no geometry reason was forced. */
  expectedReason: GeometryRejection | null;
  /** Number of label places the corners were shifted for a wrong start (0 when not forced). */
  startShift: 0 | 1 | 2 | 3;
}

type Pt = { x: number; y: number };
const pt = (p: Pt): OriginalPoint => originalPoint(p.x, p.y);

/**
 * Quads for Corner_Validation. With no force flag the quad is a valid clockwise convex quadrilateral.
 * Each flag injects one defect, and several flags can be combined to exercise rejection precedence.
 */
export function cornerQuadArbitrary(options: CornerQuadOptions = {}): fc.Arbitrary<GeneratedCornerQuad> {
  const photoSize = options.photoSize ?? originalSize(1000, 800);
  const { width: w, height: h } = photoSize;
  const jitter = (cx: number, cy: number) =>
    fc
      .tuple(fc.double({ min: -0.04, max: 0.04, noNaN: true }), fc.double({ min: -0.04, max: 0.04, noNaN: true }))
      .map(([dx, dy]): Pt => ({ x: (cx + dx) * w, y: (cy + dy) * h }));

  const baseArb: fc.Arbitrary<Quad<Pt>> = options.base
    ? fc.constant(options.base.map((p) => ({ x: p.x, y: p.y })) as Quad<Pt>)
    : fc.tuple(jitter(0.2, 0.2), jitter(0.8, 0.2), jitter(0.8, 0.8), jitter(0.2, 0.8));

  return fc
    .record({
      base: baseArb,
      dupIndex: fc.integer({ min: 0, max: 3 }),
      dupOther: fc.integer({ min: 1, max: 3 }),
      dupFraction: fc.double({ min: 0, max: 0.015, noNaN: true }),
      dupAngle: fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }),
      collinearT: fc.double({ min: 1.3, max: 2, noNaN: true }),
      shift: fc.integer({ min: 1, max: 3 }),
    })
    .map((g) => {
      let q: Pt[] = g.base.map((p) => ({ ...p }));
      const forced: GeometryRejection[] = [];
      let startShift: 0 | 1 | 2 | 3 = 0;
      const swap = (i: number, j: number) => {
        [q[i], q[j]] = [q[j]!, q[i]!];
      };

      if (options.forceWrongStart) {
        startShift = g.shift as 1 | 2 | 3;
        q = q.map((_, i) => q[(i + startShift) % 4]!);
      }
      if (options.forceOutOfOrder) {
        swap(1, 3); // reverses the winding
        forced.push('out_of_order_corners');
      }
      if (options.forceCrossed) {
        swap(2, 3); // bow-tie
        forced.push('crossed_corners');
      }
      if (options.forceCollinear) {
        // third corner onto the line through the first two, beyond the second
        q[2] = { x: q[0]!.x + g.collinearT * (q[1]!.x - q[0]!.x), y: q[0]!.y + g.collinearT * (q[1]!.y - q[0]!.y) };
        forced.push('nearly_collinear_corners');
      }
      if (options.forceDuplicate) {
        const i = g.dupIndex;
        const j = (i + g.dupOther) % 4;
        const d = g.dupFraction * Math.min(w, h);
        q[j] = { x: q[i]!.x + d * Math.cos(g.dupAngle), y: q[i]!.y + d * Math.sin(g.dupAngle) };
        forced.push('duplicate_corners');
      }

      const order: GeometryRejection[] = [
        'duplicate_corners',
        'nearly_collinear_corners',
        'crossed_corners',
        'out_of_order_corners',
      ];
      return {
        corners: q.map(pt) as Quad<OriginalPoint>,
        photoSize,
        forced: order.filter((r) => forced.includes(r)),
        expectedReason: order.find((r) => forced.includes(r)) ?? null,
        startShift,
      };
    });
}
