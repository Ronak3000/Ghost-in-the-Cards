// The single luminance and darkness rule, shared by Corner_Validation (Top_Indicator check) and the Decoder.
// Operates on Working pixels only. Pixel (i, j) covers [i, i+1) x [j, j+1); its center is (i + 0.5, j + 0.5).

import type { Quad, WorkingPixels, WorkingPoint } from '../types';

/** Luminance (0..255) of an RGBA pixel, Rec. 709 weights on the stored values. Alpha is ignored. */
export function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Luminance of the pixel at integer column x, row y. Caller guarantees the coordinates are in range. */
export function pixelLuminance(image: WorkingPixels, x: number, y: number): number {
  const i = (y * image.width + x) * 4;
  return luminance(image.data[i] ?? 0, image.data[i + 1] ?? 0, image.data[i + 2] ?? 0);
}

/** A pixel is dark when its luminance is below this fraction of the local paper luminance. */
export const DARK_RATIO = 0.55;

/** Paper luminance assumed when the caller supplies none (evenly lit white paper). */
export const DEFAULT_PAPER_LUMINANCE = 255;

/**
 * The darkness rule: `luma < DARK_RATIO * paperLuminance`.
 * Because it is relative to the paper level, a smooth multiplicative lighting change (a brightness gradient)
 * scales ink and paper together and does not change the result when `paperLuminance` is measured nearby.
 */
export function isDark(luma: number, paperLuminance: number = DEFAULT_PAPER_LUMINANCE): boolean {
  return luma < DARK_RATIO * paperLuminance;
}

/**
 * True when `p` lies inside or on the boundary of the convex quad (any vertex winding).
 * A degenerate quad (zero area) contains nothing.
 */
export function pointInConvexQuad(p: { x: number; y: number }, quad: Quad<{ x: number; y: number }>): boolean {
  let positive = false;
  let negative = false;
  for (let k = 0; k < 4; k++) {
    const a = quad[k]!;
    const b = quad[(k + 1) % 4]!;
    const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (cross > 0) positive = true;
    else if (cross < 0) negative = true;
    if (positive && negative) return false;
  }
  return positive || negative;
}

export interface QuadSample {
  /** Pixels whose centers lie inside the quad and inside the image. */
  total: number;
  dark: number;
  /** dark / total, or 0 when no pixel center lies inside the quad. */
  fraction: number;
  /** Mean luminance (0..255) of those pixels, or 0 when no pixel center lies inside the quad. */
  meanLuminance: number;
}

export interface SampleOptions {
  /** Luminance of unprinted paper near the quad. Defaults to 255. */
  paperLuminance?: number;
}

/** Counts dark pixels among those whose centers lie inside the quad. Reads nothing outside the quad. */
export function sampleQuad(
  image: WorkingPixels,
  quad: Quad<WorkingPoint>,
  options: SampleOptions = {},
): QuadSample {
  const paper = options.paperLuminance ?? DEFAULT_PAPER_LUMINANCE;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const q of quad) {
    if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) return { total: 0, dark: 0, fraction: 0, meanLuminance: 0 };
    minX = Math.min(minX, q.x);
    maxX = Math.max(maxX, q.x);
    minY = Math.min(minY, q.y);
    maxY = Math.max(maxY, q.y);
  }
  // Pixel i has center i + 0.5, so it is a candidate when minX <= i + 0.5 <= maxX.
  const x0 = Math.max(0, Math.ceil(minX - 0.5));
  const x1 = Math.min(image.width - 1, Math.floor(maxX - 0.5));
  const y0 = Math.max(0, Math.ceil(minY - 0.5));
  const y1 = Math.min(image.height - 1, Math.floor(maxY - 0.5));
  let total = 0;
  let dark = 0;
  let sum = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!pointInConvexQuad({ x: x + 0.5, y: y + 0.5 }, quad)) continue;
      total++;
      const luma = pixelLuminance(image, x, y);
      sum += luma;
      if (isDark(luma, paper)) dark++;
    }
  }
  return { total, dark, fraction: total === 0 ? 0 : dark / total, meanLuminance: total === 0 ? 0 : sum / total };
}

/** Fraction of dark pixels (pixel centers inside the quad) of a Working_Image. 0 when the quad holds no pixel center. */
export function darkFractionInQuad(
  image: WorkingPixels,
  quad: Quad<WorkingPoint>,
  options: SampleOptions = {},
): number {
  return sampleQuad(image, quad, options).fraction;
}

/**
 * Estimates local paper luminance from the pixels inside a quad as a high percentile (default 90th).
 * Intended for a quad placed over unprinted paper near the region being classified.
 * Returns DEFAULT_PAPER_LUMINANCE when the quad holds no pixel center.
 */
export function estimatePaperLuminance(image: WorkingPixels, quad: Quad<WorkingPoint>, percentile = 0.9): number {
  return paperLuminanceIn(image, quad, percentile) ?? DEFAULT_PAPER_LUMINANCE;
}

/**
 * The same estimate as `estimatePaperLuminance`, or undefined when the quad holds no pixel center (for example a
 * quad outside the image), so the caller can ignore that quad instead of assuming white paper.
 */
export function paperLuminanceIn(image: WorkingPixels, quad: Quad<WorkingPoint>, percentile = 0.9): number | undefined {
  if (!quad.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y))) return undefined;
  const values: number[] = [];
  const xs = quad.map((q) => q.x);
  const ys = quad.map((q) => q.y);
  const x0 = Math.max(0, Math.ceil(Math.min(...xs) - 0.5));
  const x1 = Math.min(image.width - 1, Math.floor(Math.max(...xs) - 0.5));
  const y0 = Math.max(0, Math.ceil(Math.min(...ys) - 0.5));
  const y1 = Math.min(image.height - 1, Math.floor(Math.max(...ys) - 0.5));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (pointInConvexQuad({ x: x + 0.5, y: y + 0.5 }, quad)) values.push(pixelLuminance(image, x, y));
    }
  }
  if (values.length === 0) return undefined;
  values.sort((a, b) => a - b);
  return values[Math.min(values.length - 1, Math.floor(percentile * values.length))]!;
}
