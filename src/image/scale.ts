// The only module that converts between original and working pixels.
// Coordinates are continuous: pixel (i, j) covers [i, i+1) x [j, j+1), origin at the top-left corner of
// the top-left pixel, so conversion is a pure per-axis multiply/divide with no half-pixel offset.

import type {
  CardPoint,
  CardToPhotoMapping,
  CardToWorkingMapping,
  OriginalPoint,
  OriginalRect,
  OriginalSize,
  PreparedImage,
  ScaleFactor,
  WorkingPixels,
  WorkingPoint,
  WorkingRect,
  WorkingSize,
} from '../types';

export const MAX_WORKING_DIMENSION = 1600;

/** Working size: longest side capped at MAX_WORKING_DIMENSION, never upscaled, each side at least 1 px. */
export function workingSizeFor(original: OriginalSize): WorkingSize {
  const nominal = Math.min(1, MAX_WORKING_DIMENSION / Math.max(original.width, original.height));
  return {
    width: Math.max(1, Math.round(original.width * nominal)),
    height: Math.max(1, Math.round(original.height * nominal)),
  } as WorkingSize;
}

/** Per-axis factor from the ACTUAL (rounded) sizes, so the corner-to-corner stretch matches exactly. */
export function computeScaleFactor(original: OriginalSize, working: WorkingSize): ScaleFactor {
  return {
    scaleX: working.width / original.width,
    scaleY: working.height / original.height,
  } as ScaleFactor;
}

export function toWorking(p: OriginalPoint, s: ScaleFactor): WorkingPoint;
export function toWorking(r: OriginalRect, s: ScaleFactor): WorkingRect;
export function toWorking(r: OriginalSize, s: ScaleFactor): WorkingSize;
export function toWorking(
  v: OriginalPoint | OriginalRect | OriginalSize,
  s: ScaleFactor,
): WorkingPoint | WorkingRect | WorkingSize {
  return scaleBy(v, s.scaleX, s.scaleY) as WorkingPoint | WorkingRect | WorkingSize;
}

export function toOriginal(p: WorkingPoint, s: ScaleFactor): OriginalPoint;
export function toOriginal(r: WorkingRect, s: ScaleFactor): OriginalRect;
export function toOriginal(r: WorkingSize, s: ScaleFactor): OriginalSize;
export function toOriginal(
  v: WorkingPoint | WorkingRect | WorkingSize,
  s: ScaleFactor,
): OriginalPoint | OriginalRect | OriginalSize {
  return scaleBy(v, 1 / s.scaleX, 1 / s.scaleY) as OriginalPoint | OriginalRect | OriginalSize;
}

function scaleBy(v: object, fx: number, fy: number): object {
  const o = v as { x?: number; y?: number; width?: number; height?: number };
  const out: { x?: number; y?: number; width?: number; height?: number } = {};
  if (o.x !== undefined) out.x = o.x * fx;
  if (o.y !== undefined) out.y = o.y * fy;
  if (o.width !== undefined) out.width = o.width * fx;
  if (o.height !== undefined) out.height = o.height * fy;
  return out;
}

/**
 * Composes a working-space mapping with diag(1/scaleX, 1/scaleY, 1) so toImage returns original pixels.
 * Applying the diagonal scale before/after the homography is exactly the composed homography.
 */
export function rescaleMapping(m: CardToWorkingMapping, s: ScaleFactor): CardToPhotoMapping {
  return {
    toImage: (p: CardPoint) => {
      const w = m.toImage(p);
      return { x: w.x / s.scaleX, y: w.y / s.scaleY } as OriginalPoint;
    },
    toCard: (p: OriginalPoint) => m.toCard({ x: p.x * s.scaleX, y: p.y * s.scaleY } as WorkingPoint),
  };
}

/** Raw RGBA pixels of the original photograph (structurally compatible with ImageData). */
export interface RawPixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/**
 * Pure resampler. Produces the Working_Image by box (area-average) filtering, stretched corner to corner.
 * When the working size equals the original size, the working pixels are the original pixels (same buffer,
 * not modified). The source is never mutated.
 */
export function prepareImage(source: RawPixels): PreparedImage {
  if (!(source.width >= 1 && source.height >= 1) || source.data.length !== source.width * source.height * 4) {
    throw new Error('prepareImage: pixel buffer does not match its width and height');
  }
  const original = { width: source.width, height: source.height } as OriginalSize;
  const workingSize = workingSizeFor(original);
  const scale = computeScaleFactor(original, workingSize);
  if (workingSize.width === original.width && workingSize.height === original.height) {
    return { original, working: { width: source.width, height: source.height, data: source.data }, scale };
  }
  return { original, working: boxResample(source, workingSize.width, workingSize.height), scale };
}

function boxResample(src: RawPixels, dw: number, dh: number): WorkingPixels {
  const sw = src.width;
  const sh = src.height;
  // Horizontal pass: sw x sh -> dw x sh (floats), then vertical pass: -> dw x dh.
  const tmp = new Float64Array(dw * sh * 4);
  const xr = sw / dw;
  for (let dx = 0; dx < dw; dx++) {
    const a = dx * xr;
    const b = (dx + 1) * xr;
    const first = Math.floor(a);
    const last = Math.min(sw - 1, Math.ceil(b) - 1);
    for (let y = 0; y < sh; y++) {
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let x = first; x <= last; x++) {
          const w = Math.min(x + 1, b) - Math.max(x, a);
          sum += w * (src.data[(y * sw + x) * 4 + c] ?? 0);
        }
        tmp[(y * dw + dx) * 4 + c] = sum / xr;
      }
    }
  }
  const out = new Uint8ClampedArray(dw * dh * 4);
  const yr = sh / dh;
  for (let dy = 0; dy < dh; dy++) {
    const a = dy * yr;
    const b = (dy + 1) * yr;
    const first = Math.floor(a);
    const last = Math.min(sh - 1, Math.ceil(b) - 1);
    for (let dx = 0; dx < dw; dx++) {
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let y = first; y <= last; y++) {
          const w = Math.min(y + 1, b) - Math.max(y, a);
          sum += w * (tmp[(y * dw + dx) * 4 + c] ?? 0);
        }
        out[(dy * dw + dx) * 4 + c] = Math.round(sum / yr);
      }
    }
  }
  return { width: dw, height: dh, data: out };
}
