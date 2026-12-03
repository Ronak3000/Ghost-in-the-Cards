// Aligner: fits the homography from Card_Coordinates (unit square) to four photo corners.
// Corner order: top-left, top-right, bottom-right, bottom-left.

import type { CardMapping, CardPoint, Point, Quad } from '../types';
import { applyHomography, invert3, solveHomography } from './homography';

export { AlignmentError } from './homography';

/** Card_Coordinates of the four alignment points, in labeled order TL, TR, BR, BL. */
const UNIT_SQUARE = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
] as const;

export function computeMapping<S extends 'original' | 'working'>(corners: Quad<Point<S>>): CardMapping<S> {
  const h = solveHomography(UNIT_SQUARE, corners);
  const inv = invert3(h);
  return {
    toImage: (p: CardPoint) => applyHomography(h, p) as Point<S>,
    toCard: (p: Point<S>) => applyHomography(inv, p) as CardPoint,
  };
}

export const aligner = { computeMapping };
