// Corner_Validation geometry checks (Requirements 4.10 to 4.14, 4.18).
// Also holds the Top_Indicator check (4.19 to 4.22) and `validateCorners`, which runs it after `checkGeometry`.
// The indicator check measures each sampling region against the paper level beside it (task 10.16), so it also
// works under dim, uneven light (Requirement 3.12).
// All points are OriginalPoints in the labeled order TL, TR, BR, BL on the y-down photograph.

import { CARD_LAYOUT, type EdgeName } from '../card/cardLayout';
import { darkFractionInQuad, DEFAULT_PAPER_LUMINANCE, paperLuminanceIn } from '../image/sampling';
import { toWorking } from '../image/scale';
import type { CardPoint, CardRect, OriginalPoint, OriginalSize, PreparedImage, Quad, WorkingPoint } from '../types';
import { AlignmentError, applyHomography, solveHomography, type Mat3 } from './homography';

export type GeometryRejection =
  | 'duplicate_corners'
  | 'nearly_collinear_corners'
  | 'crossed_corners'
  | 'out_of_order_corners';

/** Assumed thresholds from Requirements 4.10 and 4.11. */
export const DUPLICATE_DISTANCE_FRACTION = 0.02; // of the shorter photo side
export const MIN_TRIANGLE_AREA_FRACTION = 0.01; // of the photo area
export const MIN_INTERIOR_ANGLE_DEG = 20;
export const MAX_INTERIOR_ANGLE_DEG = 160;

type P = { x: number; y: number };

/** z component of (b - a) x (c - a). Positive is a clockwise turn a -> b -> c on a y-down photograph. */
function cross(a: P, b: P, c: P): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function triangleArea(a: P, b: P, c: P): number {
  return Math.abs(cross(a, b, c)) / 2;
}

const TRIPLES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 2],
  [0, 1, 3],
  [0, 2, 3],
  [1, 2, 3],
];

function hasDuplicate(corners: Quad<OriginalPoint>, photoSize: OriginalSize): boolean {
  const limit = DUPLICATE_DISTANCE_FRACTION * Math.min(photoSize.width, photoSize.height);
  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) {
      const d = Math.hypot(corners[i]!.x - corners[j]!.x, corners[i]!.y - corners[j]!.y);
      if (d <= limit) return true; // identical corners (d = 0) are always caught, even for a zero limit
    }
  }
  return false;
}

/** Interior angle in degrees at corner i of the quad in labeled order, in [0, 180]. */
function interiorAngleDeg(corners: Quad<OriginalPoint>, i: number): number {
  const prev = corners[(i + 3) % 4]!;
  const cur = corners[i]!;
  const next = corners[(i + 1) % 4]!;
  const ux = prev.x - cur.x;
  const uy = prev.y - cur.y;
  const vx = next.x - cur.x;
  const vy = next.y - cur.y;
  return (Math.atan2(Math.abs(ux * vy - uy * vx), ux * vx + uy * vy) * 180) / Math.PI;
}

function isNearlyCollinear(corners: Quad<OriginalPoint>, photoSize: OriginalSize): boolean {
  const minArea = MIN_TRIANGLE_AREA_FRACTION * photoSize.width * photoSize.height;
  for (const [a, b, c] of TRIPLES) {
    if (triangleArea(corners[a]!, corners[b]!, corners[c]!) < minArea) return true;
  }
  for (let i = 0; i < 4; i++) {
    const angle = interiorAngleDeg(corners, i);
    if (angle < MIN_INTERIOR_ANGLE_DEG || angle > MAX_INTERIOR_ANGLE_DEG) return true;
  }
  return false;
}

/** True when segments ab and cd properly cross (each segment's endpoints lie strictly on opposite sides of the other). */
function segmentsCross(a: P, b: P, c: P, d: P): boolean {
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

function isCrossed(corners: Quad<OriginalPoint>): boolean {
  const [tl, tr, br, bl] = corners;
  return segmentsCross(tl, tr, br, bl) || segmentsCross(tr, br, bl, tl);
}

/** Every turn TL->TR->BR->BL->TL must be clockwise on the y-down photograph. */
function isClockwiseConvex(corners: Quad<OriginalPoint>): boolean {
  for (let i = 0; i < 4; i++) {
    if (!(cross(corners[i]!, corners[(i + 1) % 4]!, corners[(i + 2) % 4]!) > 0)) return false;
  }
  return true;
}

/**
 * Runs the four pure-geometry checks in the fixed order of Requirement 4.14 and returns the first
 * failing reason, or null when all four pass. Reads no pixels.
 */
export function checkGeometry(corners: Quad<OriginalPoint>, photoSize: OriginalSize): GeometryRejection | null {
  if (hasDuplicate(corners, photoSize)) return 'duplicate_corners';
  if (isNearlyCollinear(corners, photoSize)) return 'nearly_collinear_corners';
  if (isCrossed(corners)) return 'crossed_corners';
  if (!isClockwiseConvex(corners)) return 'out_of_order_corners';
  return null;
}

/** Assumed thresholds from Requirement 4.19: the indicator edge must be at least half dark and lead every other edge by 25 points. */
export const INDICATOR_MIN_DARK_FRACTION = 0.5;
export const INDICATOR_MIN_LEAD = 0.25;

const CARD_EDGES: readonly EdgeName[] = ['top', 'right', 'bottom', 'left'];

const UNIT_SQUARE: readonly CardPoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
] as CardPoint[];

export type CornerValidationResult =
  | { status: 'rejected'; reason: GeometryRejection }
  | {
      status: 'rejected';
      reason: 'wrong_start_corner';
      /** The tapped corner that should have been tapped first. */
      startFrom: { tappedIndex: 1 | 2 | 3; point: OriginalPoint };
    }
  | { status: 'passed'; topIndicator: 'confirmed' | 'indeterminate' };

/** A Card_Coordinates rectangle through the Provisional_Mapping, as a quad in working pixels. */
function workingQuad(r: CardRect, mapping: Mat3, image: PreparedImage): Quad<WorkingPoint> {
  const cardCorners: CardPoint[] = [
    { x: r.x, y: r.y },
    { x: r.x + r.width, y: r.y },
    { x: r.x + r.width, y: r.y + r.height },
    { x: r.x, y: r.y + r.height },
  ] as CardPoint[];
  return cardCorners.map((c) => toWorking(applyHomography(mapping, c) as OriginalPoint, image.scale)) as Quad<WorkingPoint>;
}

/**
 * Local paper luminance for the sampling region of `edge`: the brighter of the two paper strips beside it
 * (CARD_LAYOUT.topIndicatorPaperRegions), each summarized by its 90th percentile. Never read from inside the
 * sampling region, which lies on the bar for the edge that carries it. A strip outside the photo is ignored; with
 * both outside, the default white paper level is used.
 */
function paperBeside(edge: EdgeName, mapping: Mat3, image: PreparedImage): number {
  let best: number | undefined;
  for (const r of CARD_LAYOUT.topIndicatorPaperRegions(edge)) {
    const p = paperLuminanceIn(image.working, workingQuad(r, mapping, image));
    if (p !== undefined && (best === undefined || p > best)) best = p;
  }
  return best ?? DEFAULT_PAPER_LUMINANCE;
}

/**
 * Dark-pixel fraction of each card edge's Top_Indicator sampling region (order top, right, bottom, left) seen
 * through the tapped corners, each against the paper level measured beside it, so dim or uneven light does not
 * make every region dark. Builds the Provisional_Mapping straight from homography.ts (never through the Aligner)
 * and discards it. Null when the corners give no mapping.
 */
export function topIndicatorEdgeFractions(corners: Quad<OriginalPoint>, image: PreparedImage): number[] | null {
  let mapping: Mat3;
  try {
    mapping = solveHomography(UNIT_SQUARE, corners);
  } catch (e) {
    if (e instanceof AlignmentError) return null;
    throw e;
  }
  return CARD_EDGES.map((edge) =>
    darkFractionInQuad(image.working, workingQuad(CARD_LAYOUT.topIndicatorSamplingRegion(edge), mapping, image), {
      paperLuminance: paperBeside(edge, mapping, image),
    }),
  );
}

/**
 * Index (0..3) of the tapped edge that carries the printed Top_Indicator, or null when no edge qualifies.
 * Tapped edge k runs from corner k to corner k+1 and receives the card edge [top, right, bottom, left][k].
 */
function findIndicatorEdge(corners: Quad<OriginalPoint>, image: PreparedImage): number | null {
  const fractions: readonly number[] | null = topIndicatorEdgeFractions(corners, image);
  if (fractions === null) return null;
  for (let k = 0; k < 4; k++) {
    const f: number = fractions[k]!;
    if (f < INDICATOR_MIN_DARK_FRACTION) continue;
    if (fractions.every((g, j) => j === k || f - g >= INDICATOR_MIN_LEAD)) return k;
  }
  return null;
}

/**
 * Corner_Validation: four geometry checks in fixed order, then the Top_Indicator check. Pixels are read only
 * when all four geometry checks pass. Accepts `(corners, image)` as in the design, or `(image, corners)`.
 */
export function validateCorners(corners: Quad<OriginalPoint>, image: PreparedImage): CornerValidationResult;
export function validateCorners(image: PreparedImage, corners: Quad<OriginalPoint>): CornerValidationResult;
export function validateCorners(
  a: Quad<OriginalPoint> | PreparedImage,
  b: Quad<OriginalPoint> | PreparedImage,
): CornerValidationResult {
  const corners = (Array.isArray(a) ? a : b) as Quad<OriginalPoint>;
  const image = (Array.isArray(a) ? b : a) as PreparedImage;
  const geometry = checkGeometry(corners, image.original);
  if (geometry !== null) return { status: 'rejected', reason: geometry };
  const k = findIndicatorEdge(corners, image);
  if (k === null) return { status: 'passed', topIndicator: 'indeterminate' };
  if (k === 0) return { status: 'passed', topIndicator: 'confirmed' };
  return {
    status: 'rejected',
    reason: 'wrong_start_corner',
    startFrom: { tappedIndex: k as 1 | 2 | 3, point: corners[k]! },
  };
}
