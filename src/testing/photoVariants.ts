// Test-only photo variants for the scanner case matrix (task 10.15, Requirements 18.24, 3.12, 5.19).
//
// Every variant starts from real image pixels (the bundled PNGs, decoded with src/testing/pngDecoder.ts) and a
// known transform. The same transform is applied to the ground truth from the image's .truth.json, so the
// transformed truth is computed from the transform, never measured from the pixels.
//
// Geometric transforms are similarities from source pixel coordinates to destination pixel coordinates
// (continuous coordinates: pixel (i, j) covers [i, i+1) x [j, j+1), as in src/image/scale.ts):
//     x' = a x - b y + tx,    y' = b x + a y + ty,    scale s = hypot(a, b).
// Points map through the similarity and lengths (Choice widths) scale by s. Pixels are resampled by inverse
// mapping with bilinear sampling. When the transform shrinks the image, each destination pixel averages
// ceil(1 / s)^2 bilinear samples spread over its footprint, as an image editor or a phone would downscale.
// Destination pixels whose sample lies outside the source get a fill value (the "desk" around the photo).
//
// Lighting multiplies pixel values and moves no point. Marks are painted in Card_Coordinates through the image's
// truth homography, solved from its four truth corners with src/decode/homography.ts. All positions on the card
// come from CARD_LAYOUT.
//
// Images are gray (R = G = B), like the bundled PNGs, because the local PNG encoder writes gray PNGs.

import { CARD_LAYOUT, SCAN_AREA_SIDE_MM, type ChoiceIndex, type CornerName } from '../card/cardLayout';
import { applyHomography, invert3, solveHomography, type Mat3 } from '../decode/homography';
import type { RawPixels } from '../image/scale';
import { cardRect, type CardRect } from '../types';

export interface XY {
  readonly x: number;
  readonly y: number;
}

/** Ground truth of one photo, in that photo's own pixels (the same fields as public/demo/*.truth.json). */
export interface PhotoTruth {
  readonly width: number;
  readonly height: number;
  /** Outer corners of the four Corner_Markers, in card order TL, TR, BR, BL. */
  readonly corners: readonly XY[];
  /** Center of every Choice region, [row][choice]. */
  readonly choiceCenters: readonly (readonly XY[])[];
  /** Width of every Choice region (distance between its left and right edge midpoints), [row][choice]. */
  readonly choiceWidths: readonly (readonly number[])[];
}

export interface Photo {
  readonly pixels: RawPixels;
  readonly truth: PhotoTruth;
}

/** x' = a x - b y + tx, y' = b x + a y + ty. */
export interface Similarity {
  readonly a: number;
  readonly b: number;
  readonly tx: number;
  readonly ty: number;
}

/** Luma of the desk around a photo (exposed background after rotation or embedding). */
export const DESK_GRAY = 200;

/** Card corner order used by every truth file. */
export const CORNER_ORDER: readonly CornerName[] = ['top_left', 'top_right', 'bottom_right', 'bottom_left'];

// ---------------------------------------------------------------- similarity helpers

export function mapPoint(t: Similarity, p: XY): XY {
  return { x: t.a * p.x - t.b * p.y + t.tx, y: t.b * p.x + t.a * p.y + t.ty };
}

export function similarityScale(t: Similarity): number {
  return Math.hypot(t.a, t.b);
}

export function invertSimilarity(t: Similarity): Similarity {
  const d = t.a * t.a + t.b * t.b;
  const a = t.a / d;
  const b = -t.b / d;
  return { a, b, tx: -(a * t.tx - b * t.ty), ty: -(b * t.tx + a * t.ty) };
}

/** The truth of a photo after the transform `t`, for a destination image of the given size. */
export function transformTruth(truth: PhotoTruth, t: Similarity, width: number, height: number): PhotoTruth {
  const s = similarityScale(t);
  return {
    width,
    height,
    corners: truth.corners.map((p) => mapPoint(t, p)),
    choiceCenters: truth.choiceCenters.map((row) => row.map((p) => mapPoint(t, p))),
    choiceWidths: truth.choiceWidths.map((row) => row.map((w) => w * s)),
  };
}

// ---------------------------------------------------------------- gray buffers

function grayOf(pixels: RawPixels): Float32Array {
  const { width, height, data } = pixels;
  if (data.length !== width * height * 4) throw new RangeError('pixel buffer size does not match width x height');
  const out = new Float32Array(width * height);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    if (data[j] !== data[j + 1] || data[j] !== data[j + 2]) throw new RangeError('photoVariants handles gray images only');
    out[i] = data[j]!;
  }
  return out;
}

function fromGray(gray: Float32Array, width: number, height: number): RawPixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    const v = Math.round(gray[i]!); // Uint8ClampedArray clamps to 0..255
    data[j] = v;
    data[j + 1] = v;
    data[j + 2] = v;
    data[j + 3] = 255;
  }
  return { width, height, data };
}

// ---------------------------------------------------------------- geometric transforms

/** Resamples `photo` through the similarity `t` into a width x height image, and transforms its truth. */
export function warpPhoto(photo: Photo, t: Similarity, width: number, height: number, fill: number = DESK_GRAY): Photo {
  if (!(Number.isInteger(width) && Number.isInteger(height) && width >= 1 && height >= 1)) {
    throw new RangeError('destination size must be positive integers');
  }
  const src = grayOf(photo.pixels);
  const sw = photo.pixels.width;
  const sh = photo.pixels.height;
  const inv = invertSimilarity(t);
  const s = similarityScale(t);
  const ss = s < 1 ? Math.ceil(1 / s - 1e-9) : 1;
  const acc = new Float32Array(width * height);
  if (inv.b === 0) {
    warpAxisAligned(src, sw, sh, inv, ss, width, height, fill, acc);
  } else {
    warpGeneral(src, sw, sh, inv, ss, width, height, fill, acc);
  }
  const n = ss * ss;
  if (n > 1) for (let i = 0; i < acc.length; i++) acc[i] = acc[i]! / n;
  return { pixels: fromGray(acc, width, height), truth: transformTruth(photo.truth, t, width, height) };
}

/**
 * Bilinear taps along one axis for continuous source coordinates (pixel i has its center at i + 0.5, indices
 * clamped at the border): first index, second index, weight of the second. Index -1 marks a sample outside [0, n].
 */
function axisTaps(coords: Float64Array, n: number): { i0: Int32Array; i1: Int32Array; w: Float32Array } {
  const i0 = new Int32Array(coords.length);
  const i1 = new Int32Array(coords.length);
  const w = new Float32Array(coords.length);
  for (let k = 0; k < coords.length; k++) {
    const u = coords[k]!;
    if (!(u >= 0 && u <= n)) {
      i0[k] = -1;
      continue;
    }
    const f = Math.min(n - 1, Math.max(0, u - 0.5));
    const a = Math.floor(f);
    i0[k] = a;
    i1[k] = a + 1 < n ? a + 1 : a;
    w[k] = f - a;
  }
  return { i0, i1, w };
}

/** Scale and translation only: the bilinear taps are separable, so they are computed once per column and row. */
function warpAxisAligned(
  src: Float32Array, sw: number, sh: number, inv: Similarity, ss: number,
  width: number, height: number, fill: number, acc: Float32Array,
): void {
  const xs = new Float64Array(width * ss);
  for (let k = 0; k < xs.length; k++) xs[k] = inv.a * (Math.floor(k / ss) + ((k % ss) + 0.5) / ss) + inv.tx;
  const ys = new Float64Array(height * ss);
  for (let k = 0; k < ys.length; k++) ys[k] = inv.a * (Math.floor(k / ss) + ((k % ss) + 0.5) / ss) + inv.ty;
  const cx = axisTaps(xs, sw);
  const cy = axisTaps(ys, sh);
  for (let ky = 0; ky < ys.length; ky++) {
    const row = Math.floor(ky / ss) * width;
    const y0 = cy.i0[ky]!;
    if (y0 < 0) {
      for (let x = 0; x < width; x++) acc[row + x] = acc[row + x]! + fill * ss;
      continue;
    }
    const r0 = y0 * sw;
    const r1 = cy.i1[ky]! * sw;
    const wy = cy.w[ky]!;
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let kx = x * ss; kx < (x + 1) * ss; kx++) {
        const x0 = cx.i0[kx]!;
        if (x0 < 0) {
          sum += fill;
          continue;
        }
        const x1 = cx.i1[kx]!;
        const wx = cx.w[kx]!;
        const top = src[r0 + x0]! + (src[r0 + x1]! - src[r0 + x0]!) * wx;
        const bottom = src[r1 + x0]! + (src[r1 + x1]! - src[r1 + x0]!) * wx;
        sum += top + (bottom - top) * wy;
      }
      acc[row + x] = acc[row + x]! + sum;
    }
  }
}

/** Any similarity (rotation included): every sample point is mapped back on its own. */
function warpGeneral(
  src: Float32Array, sw: number, sh: number, inv: Similarity, ss: number,
  width: number, height: number, fill: number, acc: Float32Array,
): void {
  for (let y = 0; y < height; y++) {
    for (let sy = 0; sy < ss; sy++) {
      const py = y + (sy + 0.5) / ss;
      for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let sx = 0; sx < ss; sx++) {
          const px = x + (sx + 0.5) / ss;
          // Inverse map of the sample point, in continuous source coordinates.
          const u = inv.a * px - inv.b * py + inv.tx;
          const v = inv.b * px + inv.a * py + inv.ty;
          if (!(u >= 0 && u <= sw && v >= 0 && v <= sh)) {
            sum += fill;
            continue;
          }
          // Bilinear in index space (pixel i has its center at i + 0.5), indices clamped at the image border.
          const fx = Math.min(sw - 1, Math.max(0, u - 0.5));
          const fy = Math.min(sh - 1, Math.max(0, v - 0.5));
          const x0 = Math.floor(fx);
          const y0 = Math.floor(fy);
          const x1 = x0 + 1 < sw ? x0 + 1 : x0;
          const r0 = y0 * sw;
          const r1 = (y0 + 1 < sh ? y0 + 1 : y0) * sw;
          const wx = fx - x0;
          const top = src[r0 + x0]! + (src[r0 + x1]! - src[r0 + x0]!) * wx;
          const bottom = src[r1 + x0]! + (src[r1 + x1]! - src[r1 + x0]!) * wx;
          sum += top + (bottom - top) * (fy - y0);
        }
        acc[y * width + x] = acc[y * width + x]! + sum;
      }
    }
  }
}

/** Uniform resize by `factor` (output round(W * factor) x round(H * factor)). */
export function scalePhoto(photo: Photo, factor: number): Photo {
  if (!(factor > 0 && Number.isFinite(factor))) throw new RangeError('factor must be a positive number');
  const width = Math.max(1, Math.round(photo.pixels.width * factor));
  const height = Math.max(1, Math.round(photo.pixels.height * factor));
  return warpPhoto(photo, { a: factor, b: 0, tx: 0, ty: 0 }, width, height);
}

export interface EmbedOptions {
  /** Frame (canvas) size in pixels. */
  readonly width: number;
  readonly height: number;
  /** Resize applied to the photo before placing it. Default 1. */
  readonly scale?: number;
  /** Position of the photo's top-left corner in the frame, in frame pixels. */
  readonly offsetX: number;
  readonly offsetY: number;
  readonly fill?: number;
}

/** Resizes the photo and places it at an offset in a larger frame filled with desk gray. */
export function embedPhoto(photo: Photo, o: EmbedOptions): Photo {
  const f = o.scale ?? 1;
  return warpPhoto(photo, { a: f, b: 0, tx: o.offsetX, ty: o.offsetY }, o.width, o.height, o.fill ?? DESK_GRAY);
}

/**
 * Rotates the photo about its center by `degrees` (positive is clockwise on screen, y down) and expands the canvas
 * so nothing is cut off. The exposed background is desk gray.
 */
export function rotatePhoto(photo: Photo, degrees: number, fill: number = DESK_GRAY): Photo {
  const r = (degrees * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const w = photo.pixels.width;
  const h = photo.pixels.height;
  const width = Math.ceil(w * Math.abs(c) + h * Math.abs(s) - 1e-9);
  const height = Math.ceil(w * Math.abs(s) + h * Math.abs(c) - 1e-9);
  // x' = c (x - w/2) - s (y - h/2) + width/2, y' = s (x - w/2) + c (y - h/2) + height/2
  const t: Similarity = {
    a: c,
    b: s,
    tx: width / 2 - c * (w / 2) + s * (h / 2),
    ty: height / 2 - s * (w / 2) - c * (h / 2),
  };
  return warpPhoto(photo, t, width, height, fill);
}

/** A quarter turn, 90 degrees clockwise on screen: (x, y) -> (H - y, x). Exact pixel copy. */
export function quarterTurnClockwise(photo: Photo): Photo {
  const w = photo.pixels.width;
  const h = photo.pixels.height;
  const src = photo.pixels.data;
  const data = new Uint8ClampedArray(src.length);
  // Destination is h wide and w tall. Destination pixel (X, Y) shows source pixel (Y, h - 1 - X).
  for (let Y = 0; Y < w; Y++) {
    for (let X = 0; X < h; X++) {
      const s = ((h - 1 - X) * w + Y) * 4;
      const d = (Y * h + X) * 4;
      data[d] = src[s]!;
      data[d + 1] = src[s + 1]!;
      data[d + 2] = src[s + 2]!;
      data[d + 3] = src[s + 3]!;
    }
  }
  const t: Similarity = { a: 0, b: 1, tx: h, ty: 0 };
  return { pixels: { width: h, height: w, data }, truth: transformTruth(photo.truth, t, h, w) };
}

export interface CropRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Keeps the integer rectangle `r` of the photo (exact pixel copy). Truth points outside it stay outside. */
export function cropPhoto(photo: Photo, r: CropRect): Photo {
  const { x, y, width, height } = r;
  const w = photo.pixels.width;
  const h = photo.pixels.height;
  if (![x, y, width, height].every(Number.isInteger) || x < 0 || y < 0 || width < 1 || height < 1 || x + width > w || y + height > h) {
    throw new RangeError('crop rectangle must be integer and inside the photo');
  }
  const data = new Uint8ClampedArray(width * height * 4);
  for (let j = 0; j < height; j++) {
    const start = ((y + j) * w + x) * 4;
    data.set(photo.pixels.data.subarray(start, start + width * 4), j * width * 4);
  }
  const t: Similarity = { a: 1, b: 0, tx: -x, ty: -y };
  return { pixels: { width, height, data }, truth: transformTruth(photo.truth, t, width, height) };
}

// ---------------------------------------------------------------- lighting

export interface LinearGradient {
  /** Brightness loss at the dark end: the factor falls linearly from 1 at `from` to 1 - amount at `to`. */
  readonly amount: number;
  readonly from: XY;
  readonly to: XY;
}

export interface Lighting {
  /** Multiplier on every pixel value (for example 0.45 for dim light). */
  readonly exposure: number;
  readonly gradient?: LinearGradient;
}

/** Multiplies every pixel by exposure x (1 - amount x t), t the clamped position between `from` and `to`. */
export function relight(photo: Photo, lighting: Lighting): Photo {
  const g = grayOf(photo.pixels);
  const { width, height } = photo.pixels;
  const grad = lighting.gradient;
  const dx = grad ? grad.to.x - grad.from.x : 0;
  const dy = grad ? grad.to.y - grad.from.y : 0;
  const len2 = dx * dx + dy * dy;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let f = lighting.exposure;
      if (grad && len2 > 0) {
        const t = ((x + 0.5 - grad.from.x) * dx + (y + 0.5 - grad.from.y) * dy) / len2;
        f *= 1 - grad.amount * Math.min(1, Math.max(0, t));
      }
      g[y * width + x] = g[y * width + x]! * f;
    }
  }
  return { pixels: fromGray(g, width, height), truth: photo.truth };
}

/**
 * The two points of the card that lie furthest apart along `angleDeg` (0 = toward the right, 90 = down), in
 * photo pixels. A gradient between them varies by its full amount across the card (Requirement 3.5).
 */
export function cardSpanAlong(truth: PhotoTruth, angleDeg: number): { from: XY; to: XY } {
  const r = (angleDeg * Math.PI) / 180;
  const d = { x: Math.cos(r), y: Math.sin(r) };
  const proj = truth.corners.map((p) => p.x * d.x + p.y * d.y);
  const from = truth.corners[proj.indexOf(Math.min(...proj))]!;
  const span = Math.max(...proj) - Math.min(...proj);
  return { from, to: { x: from.x + d.x * span, y: from.y + d.y * span } };
}

// ---------------------------------------------------------------- truth homography and card positions

/** Card_Coordinates to photo pixels, solved from the four truth corners (homography.ts). */
export function truthHomography(truth: PhotoTruth): Mat3 {
  return solveHomography(
    CORNER_ORDER.map((n) => CARD_LAYOUT.alignmentPoint(n)),
    truth.corners,
  );
}

export function cardToPhoto(h: Mat3, p: XY): XY {
  return applyHomography(h, p);
}

/** Outer corners of the Answer_Grid in Card_Coordinates, TL, TR, BR, BL (row 1 Forward to row 6 Repeat_Previous). */
export function answerGridCardCorners(): XY[] {
  const first = CARD_LAYOUT.choiceRegion(0, 0);
  const last = CARD_LAYOUT.choiceRegion(5, 3);
  const right = last.x + last.width;
  const bottom = last.y + last.height;
  return [
    { x: first.x, y: first.y },
    { x: right, y: first.y },
    { x: right, y: bottom },
    { x: first.x, y: bottom },
  ];
}

/**
 * Outer corners of the Answer_Grid in photo pixels, through the truth homography. `offsetsMm` moves each corner by
 * a fixed amount on the card (millimetres, x right and y down on the card) before mapping, to model a hand tap.
 */
export function answerGridCorners(truth: PhotoTruth, offsetsMm: readonly XY[] = []): XY[] {
  const h = truthHomography(truth);
  return answerGridCardCorners().map((p, i) => {
    const o = offsetsMm[i] ?? { x: 0, y: 0 };
    return cardToPhoto(h, { x: p.x + o.x / SCAN_AREA_SIDE_MM, y: p.y + o.y / SCAN_AREA_SIDE_MM });
  });
}

/** The four corners of a Card_Coordinates rectangle in photo pixels (TL, TR, BR, BL). */
export function cardRectToPhoto(truth: PhotoTruth, r: CardRect): XY[] {
  const h = truthHomography(truth);
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.width, y: r.y },
    { x: r.x + r.width, y: r.y + r.height },
    { x: r.x, y: r.y + r.height },
  ].map((p) => cardToPhoto(h, p));
}

/** Photo-pixel quad of a Corner_Marker (used to design crops and to report marker measurements). */
export function markerQuad(truth: PhotoTruth, corner: CornerName): XY[] {
  return cardRectToPhoto(truth, CARD_LAYOUT.cornerMarkerRegion(corner));
}

// ---------------------------------------------------------------- painted marks

/**
 * Multiplies by `factor` every pixel whose center lies inside the Card_Coordinates rectangle `region`, mapped
 * through the photo's truth homography. A factor below 1 darkens like pencil on paper and keeps the local lighting.
 */
export function paintInCard(photo: Photo, region: CardRect, factor: number): Photo {
  const h = truthHomography(photo.truth);
  const inv = invert3(h);
  const quad = cardRectToPhoto(photo.truth, region);
  const { width, height } = photo.pixels;
  const x0 = Math.max(0, Math.floor(Math.min(...quad.map((p) => p.x))));
  const x1 = Math.min(width - 1, Math.ceil(Math.max(...quad.map((p) => p.x))));
  const y0 = Math.max(0, Math.floor(Math.min(...quad.map((p) => p.y))));
  const y1 = Math.min(height - 1, Math.ceil(Math.max(...quad.map((p) => p.y))));
  const g = grayOf(photo.pixels);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const c = applyHomography(inv, { x: x + 0.5, y: y + 0.5 });
      if (c.x >= region.x && c.x < region.x + region.width && c.y >= region.y && c.y < region.y + region.height) {
        g[y * width + x] = g[y * width + x]! * factor;
      }
    }
  }
  return { pixels: fromGray(g, width, height), truth: photo.truth };
}

/** A Choice region shrunk by `insetMm` on every side (Card_Coordinates). */
export function insetChoice(row: number, choice: ChoiceIndex, insetMm: number): CardRect {
  const r = CARD_LAYOUT.choiceRegion(row, choice);
  const d = insetMm / SCAN_AREA_SIDE_MM;
  return cardRect(r.x + d, r.y + d, r.width - 2 * d, r.height - 2 * d);
}

/**
 * A centered vertical band of a Choice region covering `widthShare` of its width, inset `insetMm` at the top and
 * bottom (Card_Coordinates).
 */
export function choiceBand(row: number, choice: ChoiceIndex, widthShare: number, insetMm: number): CardRect {
  const r = CARD_LAYOUT.choiceRegion(row, choice);
  const d = insetMm / SCAN_AREA_SIDE_MM;
  const w = r.width * widthShare;
  return cardRect(r.x + (r.width - w) / 2, r.y + d, w, r.height - 2 * d);
}
