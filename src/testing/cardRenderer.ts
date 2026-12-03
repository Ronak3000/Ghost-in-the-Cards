// Pixel-buffer card renderer for generated test images. No canvas, no DOM.
//
// Renders the card described by CARD_LAYOUT plus a mark pattern into an RGBA buffer by inverse mapping:
// every output sample is mapped back to Card_Coordinates through the inverse of the generating homography,
// so rotation and perspective tilt are exact. The ground truth (outer marker corners, Choice centers) is
// computed from that same generating homography, never measured from the pixels.
//
// Coordinates: pixel (i, j) covers [i, i+1) x [j, j+1), origin at the top-left corner of the top-left pixel
// (the convention of src/image/scale.ts). The returned image is "the photograph", so ground truth is in
// that image's own pixels (the "original pixels" of a decode that starts from this image).
//
// What is drawn: white paper, four black corner markers, the black Top_Indicator bar, a thin dark outline just
// OUTSIDE each of the 24 Choice regions, and pencil-gray shading inside Choice regions. Header text, row
// numbers, and the worked example are not drawn; the Decoder samples none of them.

import { CARD_LAYOUT, CHOICE_ORDER, type CornerName } from '../card/cardLayout';
import { applyHomography, invert3, type Mat3 } from '../decode/homography';
import {
  cardPoint,
  originalPoint,
  originalSize,
  type CardPoint,
  type CardRect,
  type CardToPhotoMapping,
  type ChoiceClassification,
  type OriginalPoint,
  type OriginalSize,
  type Quad,
} from '../types';
import type { RawPixels } from '../image/scale';

/** One mark state per Choice: 6 rows of 4, in CHOICE_ORDER. */
export type MarkPattern = readonly (readonly ChoiceClassification[])[];

export const MAX_ROTATION_DEG = 30;
export const MAX_TILT_DEG = 25;
export const MAX_BRIGHTNESS_GRADIENT = 0.4;

/** Paper luminance before any brightness gradient. */
export const PAPER_LUMA = 255;
/** Marker and bar luminance. */
export const INK_LUMA = 0;
/** Choice outline luminance and thickness (mm). The stroke lies outside the Choice region border. */
export const OUTLINE_LUMA = 40;
export const OUTLINE_WIDTH_MM = 0.6;
/** Marked shading: graphite luma range, inset from the region border, and share of pencil-streak gaps. */
export const MARKED_LUMA_MIN = 70;
export const MARKED_LUMA_MAX = 110;
export const MARKED_INSET_MM = 0.8;
export const MARKED_GAP_SHARE = 0.05;
/** Uncertain shading: the same graphite, but only a centered band this share of the region width. */
export const UNCERTAIN_WIDTH_SHARE = 0.4;
/** Texture cell size (mm) for the deterministic graphite grain. */
const GRAIN_CELL_MM = 0.5;

export interface RenderOptions {
  /** In-plane rotation of the card, degrees, |value| <= 30. Default 0. */
  rotationDeg?: number;
  /** Perspective tilt about an in-plane axis, degrees, |value| <= 25. Default 0. */
  tiltDeg?: number;
  /** Direction of the tilt axis in the card plane, degrees. Default 0 (tilts about the horizontal axis). */
  tiltAxisDeg?: number;
  /** Brightest-to-darkest fall-off across the photo, 0..0.4. Default 0. */
  brightnessGradient?: number;
  /** Direction in which the photo gets darker, degrees (0 = toward the right). Default 0. */
  gradientAngleDeg?: number;
  /** Whole-photo clockwise quarter turns, any integer (taken mod 4). Default 0. */
  quarterTurns?: number;
  /** Downscale factor in (0, 1]. The returned photo is round(imageSize * scale) pixels square. Default 1. */
  scale?: number;
  /** Side of the full-resolution square photo, pixels. Default 1000. */
  imageSize?: number;
  /** Card side as a fraction of imageSize before tilt. Default 0.55. */
  cardFraction?: number;
  /** Card center offset from the photo center, as a fraction of imageSize. Default 0. */
  offsetX?: number;
  offsetY?: number;
  /** Samples per pixel along each axis (anti-aliasing). Default 2. */
  supersample?: number;
}

export interface RenderedCard {
  pixels: RawPixels;
  original: OriginalSize;
  /** Outer corners of the four Corner_Markers, order TL, TR, BR, BL (card-labelled, not image-labelled). */
  groundTruthCorners: Quad<OriginalPoint>;
  /** Center of each Choice region, [row][choice]. */
  choiceCenters: OriginalPoint[][];
  /** The generating mapping, card to photo pixels. */
  mapping: CardToPhotoMapping;
  homography: Mat3;
}

const CORNERS: readonly CornerName[] = ['top_left', 'top_right', 'bottom_right', 'bottom_left'];

/** A mark pattern with no marks. */
export function blankPattern(): ChoiceClassification[][] {
  return Array.from({ length: 6 }, () => ['blank', 'blank', 'blank', 'blank'] as ChoiceClassification[]);
}

/** Pattern with one marked Choice per row (index into CHOICE_ORDER) or none (null). Others are blank. */
export function patternFromChoices(choices: readonly (number | null)[]): ChoiceClassification[][] {
  const pattern = blankPattern();
  choices.slice(0, 6).forEach((choice, row) => {
    if (choice !== null) {
      if (!Number.isInteger(choice) || choice < 0 || choice >= CHOICE_ORDER.length) {
        throw new RangeError(`choice index must be 0..3 or null, got ${choice}`);
      }
      pattern[row]![choice] = 'marked';
    }
  });
  return pattern;
}

type Mat = number[]; // row-major 3x3

function mul(a: Mat, b: Mat): Mat {
  const out = new Array<number>(9).fill(0);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += a[r * 3 + k]! * b[k * 3 + c]!;
      out[r * 3 + c] = s;
    }
  }
  return out;
}

const rad = (deg: number): number => (deg * Math.PI) / 180;

function checkRange(name: string, value: number, min: number, max: number): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${name} must be between ${min} and ${max}, got ${value}`);
  }
}

/** The generating homography (card unit square to full-resolution photo pixels). */
function buildHomography(o: Required<RenderOptions>): Mat3 {
  const n = o.imageSize;
  const side = o.cardFraction * n;

  // Card (u, v) to centered card millimetre-free units: x = (u - 0.5) * side.
  const toCentered: Mat = [side, 0, -side / 2, 0, side, -side / 2, 0, 0, 1];

  const cr = Math.cos(rad(o.rotationDeg));
  const sr = Math.sin(rad(o.rotationDeg));
  const rotate: Mat = [cr, -sr, 0, sr, cr, 0, 0, 0, 1];

  // Tilt: rotate the card plane about the in-plane axis a by theta, then pinhole-project (focal = distance).
  const theta = rad(o.tiltDeg);
  const ax = Math.cos(rad(o.tiltAxisDeg));
  const ay = Math.sin(rad(o.tiltAxisDeg));
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const r00 = c + (1 - c) * ax * ax;
  const r01 = (1 - c) * ax * ay;
  const r10 = r01;
  const r11 = c + (1 - c) * ay * ay;
  const r20 = -s * ay;
  const r21 = s * ax;
  const d = 3 * side;
  const tilt: Mat = [d * r00, d * r01, 0, d * r10, d * r11, 0, r20, r21, d];

  const place: Mat = [1, 0, n / 2 + o.offsetX * n, 0, 1, n / 2 + o.offsetY * n, 0, 0, 1];

  let m = mul(place, mul(tilt, mul(rotate, toCentered)));

  // Clockwise quarter turn of the whole (square) photo: (x, y) -> (n - y, x).
  const turns = ((Math.round(o.quarterTurns) % 4) + 4) % 4;
  const quarter: Mat = [0, -1, n, 1, 0, 0, 0, 0, 1];
  for (let i = 0; i < turns; i++) m = mul(quarter, m);

  return m as unknown as Mat3;
}

interface ChoiceBox {
  rect: CardRect;
  state: ChoiceClassification;
}

/** Deterministic grain in [0, 1) from integer cell coordinates. */
function grain(ix: number, iy: number, salt: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(salt, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Builds the card-space painter: Card_Coordinates to luma (0..255) before lighting. */
function makeCardPainter(pattern: MarkPattern): (u: number, v: number) => number {
  const side = CARD_LAYOUT.scanAreaSideMm;
  const markers = CORNERS.map((name) => CARD_LAYOUT.cornerMarkerRegion(name));
  const bar = CARD_LAYOUT.topIndicatorBar();
  const stroke = OUTLINE_WIDTH_MM / side;

  const rows: ChoiceBox[][] = [];
  for (let r = 0; r < 6; r++) {
    const row: ChoiceBox[] = [];
    for (let c = 0; c < 4; c++) {
      row.push({
        rect: CARD_LAYOUT.choiceRegion(r, c as 0 | 1 | 2 | 3),
        state: pattern[r]?.[c] ?? 'blank',
      });
    }
    rows.push(row);
  }
  const bandTop = rows[0]![0]!.rect.y - stroke;
  const bandBottom = rows[5]![0]!.rect.y + rows[5]![0]!.rect.height + stroke;

  const inside = (u: number, v: number, r: CardRect): boolean =>
    u >= r.x && u < r.x + r.width && v >= r.y && v < r.y + r.height;

  return (u, v) => {
    if (u < 0 || u >= 1 || v < 0 || v >= 1) return PAPER_LUMA;
    for (const m of markers) if (inside(u, v, m)) return INK_LUMA;
    if (inside(u, v, bar)) return INK_LUMA;
    if (v < bandTop || v >= bandBottom) return PAPER_LUMA;

    for (let r = 0; r < 6; r++) {
      const first = rows[r]![0]!.rect;
      if (v < first.y - stroke || v >= first.y + first.height + stroke) continue;
      for (let c = 0; c < 4; c++) {
        const box = rows[r]![c]!;
        const rc = box.rect;
        if (u < rc.x - stroke || u >= rc.x + rc.width + stroke) continue;
        if (!inside(u, v, rc)) return OUTLINE_LUMA; // within the stroke band just outside the region
        return paintChoice(box, u, v, r * 4 + c, side);
      }
    }
    return PAPER_LUMA;
  };
}

function paintChoice(box: ChoiceBox, u: number, v: number, salt: number, side: number): number {
  if (box.state === 'blank') return PAPER_LUMA;
  const xmm = (u - box.rect.x) * side;
  const ymm = (v - box.rect.y) * side;
  const wmm = box.rect.width * side;
  const hmm = box.rect.height * side;
  if (ymm < MARKED_INSET_MM || ymm > hmm - MARKED_INSET_MM) return PAPER_LUMA;
  if (box.state === 'marked') {
    if (xmm < MARKED_INSET_MM || xmm > wmm - MARKED_INSET_MM) return PAPER_LUMA;
  } else {
    const half = (UNCERTAIN_WIDTH_SHARE * wmm) / 2;
    if (Math.abs(xmm - wmm / 2) > half) return PAPER_LUMA;
  }
  const ix = Math.floor(xmm / GRAIN_CELL_MM);
  const iy = Math.floor(ymm / GRAIN_CELL_MM);
  if (grain(ix, iy, salt) < MARKED_GAP_SHARE) return PAPER_LUMA; // pencil streak gap
  return MARKED_LUMA_MIN + (MARKED_LUMA_MAX - MARKED_LUMA_MIN) * grain(ix, iy, salt + 101);
}

/** Area-average downscale of a gray-equal RGBA square buffer to size x size. */
function boxDownscale(src: Uint8ClampedArray, srcSize: number, size: number): Uint8ClampedArray {
  if (size === srcSize) return src;
  const ratio = srcSize / size;
  const tmp = new Float64Array(size * srcSize);
  for (let dx = 0; dx < size; dx++) {
    const a = dx * ratio;
    const b = (dx + 1) * ratio;
    const first = Math.floor(a);
    const last = Math.min(srcSize - 1, Math.ceil(b) - 1);
    for (let y = 0; y < srcSize; y++) {
      let sum = 0;
      for (let x = first; x <= last; x++) sum += (Math.min(x + 1, b) - Math.max(x, a)) * src[(y * srcSize + x) * 4]!;
      tmp[y * size + dx] = sum / ratio;
    }
  }
  const out = new Uint8ClampedArray(size * size * 4);
  for (let dy = 0; dy < size; dy++) {
    const a = dy * ratio;
    const b = (dy + 1) * ratio;
    const first = Math.floor(a);
    const last = Math.min(srcSize - 1, Math.ceil(b) - 1);
    for (let dx = 0; dx < size; dx++) {
      let sum = 0;
      for (let y = first; y <= last; y++) sum += (Math.min(y + 1, b) - Math.max(y, a)) * tmp[y * size + dx]!;
      const v = Math.round(sum / ratio);
      const i = (dy * size + dx) * 4;
      out[i] = v;
      out[i + 1] = v;
      out[i + 2] = v;
      out[i + 3] = 255;
    }
  }
  return out;
}

/** Renders a card photo and its ground truth. Throws RangeError for parameters outside the supported ranges. */
export function renderCard(pattern: MarkPattern, options: RenderOptions = {}): RenderedCard {
  const o: Required<RenderOptions> = {
    rotationDeg: 0,
    tiltDeg: 0,
    tiltAxisDeg: 0,
    brightnessGradient: 0,
    gradientAngleDeg: 0,
    quarterTurns: 0,
    scale: 1,
    imageSize: 1000,
    cardFraction: 0.55,
    offsetX: 0,
    offsetY: 0,
    supersample: 2,
    ...options,
  };
  checkRange('rotationDeg', o.rotationDeg, -MAX_ROTATION_DEG, MAX_ROTATION_DEG);
  checkRange('tiltDeg', o.tiltDeg, -MAX_TILT_DEG, MAX_TILT_DEG);
  checkRange('brightnessGradient', o.brightnessGradient, 0, MAX_BRIGHTNESS_GRADIENT);
  checkRange('scale', o.scale, Number.MIN_VALUE, 1);
  checkRange('imageSize', o.imageSize, 16, 4000);
  checkRange('supersample', o.supersample, 1, 4);
  if (pattern.length !== 6 || pattern.some((row) => row.length !== 4)) {
    throw new RangeError('pattern must have 6 rows of 4 Choices');
  }

  const n = Math.round(o.imageSize);
  const full = buildHomography({ ...o, imageSize: n });
  const inverse = invert3(full);
  const paint = makeCardPainter(pattern);
  const ss = Math.round(o.supersample);

  const ga = rad(o.gradientAngleDeg);
  const gx = Math.cos(ga);
  const gy = Math.sin(ga);
  const gExtent = (Math.abs(gx) + Math.abs(gy)) * n;

  const buf = new Uint8ClampedArray(n * n * 4);
  const samples = ss * ss;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let sum = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const p = applyHomography(inverse, { x: x + (sx + 0.5) / ss, y: y + (sy + 0.5) / ss });
          sum += paint(p.x, p.y);
        }
      }
      let luma = sum / samples;
      if (o.brightnessGradient > 0) {
        const t = ((x + 0.5 - n / 2) * gx + (y + 0.5 - n / 2) * gy) / gExtent + 0.5;
        luma *= 1 - o.brightnessGradient * Math.min(1, Math.max(0, t));
      }
      const i = (y * n + x) * 4;
      buf[i] = luma;
      buf[i + 1] = luma;
      buf[i + 2] = luma;
      buf[i + 3] = 255;
    }
  }

  const size = Math.max(1, Math.round(n * o.scale));
  const data = boxDownscale(buf, n, size);
  const k = size / n; // actual per-axis factor (square photo)

  const m = full;
  const toPhoto = (p: CardPoint): OriginalPoint => {
    const q = applyHomography(m, p);
    return originalPoint(q.x * k, q.y * k);
  };
  const mapping: CardToPhotoMapping = {
    toImage: toPhoto,
    toCard: (p) => {
      const q = applyHomography(inverse, { x: p.x / k, y: p.y / k });
      return cardPoint(q.x, q.y);
    },
  };
  const scaled = [m[0] * k, m[1] * k, m[2] * k, m[3] * k, m[4] * k, m[5] * k, m[6], m[7], m[8]] as unknown as Mat3;

  const corners = CORNERS.map((name) => toPhoto(CARD_LAYOUT.alignmentPoint(name))) as Quad<OriginalPoint>;
  const choiceCenters: OriginalPoint[][] = [];
  for (let r = 0; r < 6; r++) {
    const row: OriginalPoint[] = [];
    for (let c = 0; c < 4; c++) {
      const rect = CARD_LAYOUT.choiceRegion(r, c as 0 | 1 | 2 | 3);
      row.push(toPhoto(cardPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)));
    }
    choiceCenters.push(row);
  }

  return {
    pixels: { width: size, height: size, data },
    original: originalSize(size, size),
    groundTruthCorners: corners,
    choiceCenters,
    mapping,
    homography: scaled,
  };
}
