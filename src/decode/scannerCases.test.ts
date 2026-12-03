// The scanner case matrix (tasks 10.15 and 10.16; Requirements 18.24, 3.1, 3.3, 3.5, 3.11, 3.12, 4.23, 4.25, 5.19, 7.3).
//
// Every case runs on both bundled PNGs unless noted, through the path a user takes:
//   a variant of the real PNG pixels (src/testing/photoVariants.ts, a known transform, truth transformed the same way)
//   -> local PNG encoder -> File -> the real loadImageFromFile (browser decoding stubbed as in demoPair.test.ts)
//   -> readCard (src/ui/readCard.ts): findMarkers or four taps, then validateCorners, then decode.
// readCard receives only the PreparedImage and the taps, so no file name and no expected answer reaches findMarkers,
// validateCorners, or decode (checked below). The transformed ground truth is used only to place taps and to check
// the results.
//
// Task 10.15 registered the cases that failed with `it.fails`; task 10.16 fixed them and turned them back into `it`.
// OBSERVED_FAILURES keeps the cases that still fail, with the observed failure. The numbers before and after are in
// BUILD_NOTES.md (tasks 10.15 and 10.16).

import { afterAll, beforeAll, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { CARD_LAYOUT, type ChoiceIndex } from '../card/cardLayout';
import { loadImageFromFile } from '../image/loadImage';
import { prepareImage, type RawPixels } from '../image/scale';
import { MARKED_INSET_MM } from '../testing/cardRenderer';
import { deflateFast, inflate, readDemoFile } from '../testing/nodeFiles';
import {
  answerGridCorners,
  cardSpanAlong,
  choiceBand,
  CORNER_ORDER,
  cropPhoto,
  embedPhoto,
  insetChoice,
  markerQuad,
  paintInCard,
  quarterTurnClockwise,
  relight,
  rotatePhoto,
  scalePhoto,
  type CropRect,
  type Photo,
  type PhotoTruth,
  type XY,
} from '../testing/photoVariants';
import { decodePng } from '../testing/pngDecoder';
import { encodeGrayPng } from '../testing/pngEncoder';
import { cardPoint, originalPoint } from '../types';
import type { AlignmentInputs, DecodedCard, Instruction, OriginalPoint, PreparedImage, Quad, RowResult } from '../types';
import { GRID_TAPS_NOTICE, readCard, type ReadCardDeps, type ReadCardResult, type ReadRequest } from '../ui/readCard';
import { validateCorners, type CornerValidationResult } from './cornerValidation';
import { decode } from './decoder';
import { findMarkers } from './findMarkers';

/** One line per case: the failure it is designed to catch. */
const CATCHES = {
  C1: 'a broken shared upload path, or a result coupled to the file name or an expected answer',
  C2: 'size floors in detection, too few sampled pixels per Choice, and scale rounding (400 px photo)',
  C3: 'original-to-working scale bugs, detector subsampling precision, and overlays at full resolution (4032 x 3024)',
  C4: 'axis-aligned squareness or fill tests that reject rotated markers, and outer-corner selection (30 degrees)',
  C5: 'corner order and Top_Indicator orientation after a quarter turn',
  C6: 'a fixed darkness threshold in detection, the paper level of 255 in the top-indicator check, and false flags on blank Choices',
  C7: 'detection that does not refuse a fully cut-off marker, or a recovery the user cannot carry out',
  C8: 'a truncated square at the photo edge silently used as a marker, which shifts the overlays',
  C9: 'a grid-tap recovery that depends on the decode or validation outcome',
  C10: 'faint marks read as blank or as marked, and a recovery that hides a real card problem',
} as const;

/**
 * Tests that still fail, with the observed failure. Each is registered with `it.fails`.
 * Task 10.16 fixed and removed the 34 entries for C4, C6, C8, C9, and C10 (see BUILD_NOTES.md, task 10.16).
 * The C7 recovery message and action belong to task 10.17, which removes these two entries.
 */
const OBSERVED_FAILURES: Readonly<Record<string, string>> = {
  'C7 sample-card recovery': 'the message asks the user to tap each of the four squares, and the bottom-left one is outside the photo',
  'C7 corrected-card recovery': 'the message asks the user to tap each of the four squares, and the top-left one is outside the photo',
};

const CASE_TIMEOUT_MS = 60_000;
const registered = new Set<string>();

function caseTest(id: string, catches: string, fn: () => Promise<void>): void {
  registered.add(id);
  const observed = OBSERVED_FAILURES[id];
  if (observed === undefined) it(`${id}: ${catches}`, fn, CASE_TIMEOUT_MS);
  else it.fails(`${id}: ${catches} [fails today: ${observed}]`, fn, CASE_TIMEOUT_MS);
}

// ---------------------------------------------------------------- browser decoding stub (as in demoPair.test.ts)

interface FakeBitmap {
  width: number;
  height: number;
  pixels: RawPixels;
}

function stubBrowserDecoding(seen: Uint8Array[]): void {
  vi.stubGlobal('createImageBitmap', async (blob: Blob): Promise<FakeBitmap> => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    seen.push(bytes);
    const pixels = decodePng(bytes, inflate);
    return { width: pixels.width, height: pixels.height, pixels };
  });
  vi.stubGlobal('document', {
    createElement: () => {
      let drawn: FakeBitmap | undefined;
      return {
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage: (src: FakeBitmap) => {
            drawn = src;
          },
          getImageData: () => {
            if (!drawn) throw new Error('nothing drawn');
            return { width: drawn.width, height: drawn.height, data: drawn.pixels.data };
          },
        }),
      };
    },
  });
}

const seenUploads: Uint8Array[] = [];
beforeAll(() => stubBrowserDecoding(seenUploads));
afterAll(() => {
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------- bundled images and their truth

type Stem = 'sample-card' | 'corrected-card';
const STEMS: readonly Stem[] = ['sample-card', 'corrected-card'];

interface TruthFile {
  width: number;
  height: number;
  markedChoicePerRow: (Instruction | null)[];
  corners: XY[];
  choiceCenters: XY[][];
  choiceWidths: number[][];
}

interface Bundled {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly photo: Photo;
  /** The Program the truth file declares: the marked Choice of each row before the first blank row. */
  readonly program: readonly Instruction[];
  /** The unchanged image decoded with its own truth corners. */
  readonly card: DecodedCard;
  /** Row_Content of `card`: what every variant of the same card must reproduce. */
  readonly rows: readonly RowResult[];
}

const bundledCache = new Map<Stem, Bundled>();

function bundled(stem: Stem): Bundled {
  let b = bundledCache.get(stem);
  if (b === undefined) {
    const bytes = readDemoFile(`${stem}.png`);
    const pixels = decodePng(bytes, inflate);
    const t = JSON.parse(new TextDecoder().decode(readDemoFile(`${stem}.truth.json`))) as TruthFile;
    const truth: PhotoTruth = { width: t.width, height: t.height, corners: t.corners, choiceCenters: t.choiceCenters, choiceWidths: t.choiceWidths };
    const firstBlank = t.markedChoicePerRow.indexOf(null);
    const program = t.markedChoicePerRow.slice(0, firstBlank < 0 ? 6 : firstBlank) as Instruction[];
    const card = decode(prepareImage(pixels), { corners: quadOf(truth.corners) });
    b = { bytes, photo: { pixels, truth }, program, card, rows: card.rows };
    bundledCache.set(stem, b);
  }
  return b;
}

function quadOf(points: readonly XY[]): Quad<OriginalPoint> {
  return points.map((p) => originalPoint(p.x, p.y)) as Quad<OriginalPoint>;
}

// ---------------------------------------------------------------- variants

type VariantId =
  | 'C1'
  | 'C2'
  | 'C3'
  | 'C4'
  | 'C5'
  | 'C6'
  | 'C7'
  | 'C8'
  | 'C10-light'
  | 'C10-scribble'
  | 'C10-light-dim'
  | 'C10-scribble-dim';

/** C6 lighting: every value times 0.45, and a 40 percent fall-off across the card toward the lower right. */
const dim = (p: Photo): Photo => relight(p, { exposure: 0.45, gradient: { amount: 0.4, ...cardSpanAlong(p.truth, 45) } });

/** Row 4 Forward Choice: row index 3, Choice index 0. */
const FAINT_ROW = 3;
const FAINT_CHOICE: ChoiceIndex = 0;
/** C10 light shading: 80 percent of the paper luminance across the Choice (inset like the rendered pencil shading). */
const lightShading = (p: Photo): Photo => paintInCard(p, insetChoice(FAINT_ROW, FAINT_CHOICE, MARKED_INSET_MM), 0.8);
/** C10 firm partial scribble: firm pencil (0.35 of paper) across a centered band of 40 percent of the Choice width. */
const partialScribble = (p: Photo): Photo => paintInCard(p, choiceBand(FAINT_ROW, FAINT_CHOICE, 0.4, MARKED_INSET_MM), 0.35);

/**
 * Left-side crop past (C7) or through (C8) the leftmost Corner_Marker. C7 cuts halfway between that marker and the
 * next marker from the left; C8 cuts 30 percent into the marker, so its outer corner is outside the photo.
 */
function leftCrop(truth: PhotoTruth, kind: 'past' | 'through'): CropRect {
  const markers = CORNER_ORDER.map((name) => {
    const xs = markerQuad(truth, name).map((p) => p.x);
    return { minX: Math.min(...xs), maxX: Math.max(...xs) };
  }).sort((a, b) => a.minX - b.minX);
  const [cut, next] = [markers[0]!, markers[1]!];
  const x = Math.round(kind === 'past' ? (cut.maxX + next.minX) / 2 : cut.minX + 0.3 * (cut.maxX - cut.minX));
  return { x, y: 0, width: truth.width - x, height: truth.height };
}

const BUILD: Record<VariantId, (p: Photo) => Photo> = {
  C1: (p) => p,
  C2: (p) => scalePhoto(p, 400 / Math.max(p.pixels.width, p.pixels.height)),
  C3: (p) => embedPhoto(p, { width: 4032, height: 3024, scale: 2.5, offsetX: 900, offsetY: 10 }),
  C4: (p) => rotatePhoto(p, 30),
  C5: (p) => quarterTurnClockwise(p),
  C6: dim,
  C7: (p) => cropPhoto(p, leftCrop(p.truth, 'past')),
  C8: (p) => cropPhoto(p, leftCrop(p.truth, 'through')),
  'C10-light': lightShading,
  'C10-scribble': partialScribble,
  'C10-light-dim': (p) => dim(lightShading(p)),
  'C10-scribble-dim': (p) => dim(partialScribble(p)),
};

interface Uploaded {
  /** The uploaded PNG bytes. */
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly prepared: PreparedImage;
  readonly truth: PhotoTruth;
}

const uploads = new Map<string, Promise<Uploaded>>();

/** The variant as a user uploads it: PNG bytes in a File, loaded by loadImageFromFile. Built once per file. */
function uploaded(id: VariantId, stem: Stem): Promise<Uploaded> {
  const key = `${id}:${stem}`;
  let p = uploads.get(key);
  if (p === undefined) {
    p = (async () => {
      const b = bundled(stem);
      const photo = BUILD[id](b.photo);
      // C1 uploads the bundled file itself; every other variant is encoded with the local PNG encoder
      // (zlib level 1 for speed; PNG is lossless, so the decoded pixels are the variant's pixels).
      const bytes = id === 'C1' ? b.bytes : (encodeGrayPng(photo.pixels, deflateFast) as Uint8Array<ArrayBuffer>);
      const name = id === 'C1' ? `${stem}.png` : `scan-${id}.png`;
      const loaded = await loadImageFromFile(new File([bytes], name, { type: 'image/png' }));
      return { bytes, prepared: loaded.prepared, truth: photo.truth };
    })();
    uploads.set(key, p);
  }
  return p;
}

// ---------------------------------------------------------------- reads

type ReadPath = 'markers' | 'taps' | 'grid';

/** C9 and C10 grid taps: about 1 mm from each Answer_Grid corner, in fixed directions (card millimetres). */
const GRID_TAP_OFFSETS_MM: readonly XY[] = [
  { x: 0.8, y: -0.6 },
  { x: -0.6, y: -0.8 },
  { x: 0.8, y: 0.6 },
  { x: -0.6, y: 0.8 },
];

const reads = new Map<string, Promise<{ result: ReadCardResult; up: Uploaded }>>();

/** readCard on an uploaded variant: Find markers, taps at the true corners, or taps at the Answer_Grid corners. */
function read(id: VariantId, stem: Stem, path: ReadPath): Promise<{ result: ReadCardResult; up: Uploaded }> {
  const key = `${id}:${stem}:${path}`;
  let p = reads.get(key);
  if (p === undefined) {
    p = (async () => {
      const up = await uploaded(id, stem);
      const result =
        path === 'markers'
          ? readCard(up.prepared, { kind: 'find_markers' })
          : readCard(up.prepared, {
              kind: 'tapped_corners',
              corners: quadOf(path === 'taps' ? up.truth.corners : answerGridCorners(up.truth, GRID_TAP_OFFSETS_MM)),
            });
      return { result, up };
    })();
    reads.set(key, p);
  }
  return p;
}

// ---------------------------------------------------------------- assertions

type Decoded = Extract<ReadCardResult, { kind: 'decoded' }>;

function expectDecoded(result: ReadCardResult): Decoded {
  expect(result.kind).toBe('decoded');
  return result as Decoded;
}

const dist = (a: XY, b: XY): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The positions the Highlighter draws, in original pixels: the four corners (drawCorners) and the 24 Choice centers
 * (through the card mapping), each within 5 percent of the Choice width (corners: of the smallest width).
 */
function expectOverlaysOnTruth(d: Decoded, truth: PhotoTruth): void {
  const minWidth = Math.min(...truth.choiceWidths.flat());
  d.corners.forEach((p, i) => {
    expect(dist(p, truth.corners[i]!), `corner ${CORNER_ORDER[i]}`).toBeLessThanOrEqual(0.05 * minWidth);
  });
  for (let r = 0; r < CARD_LAYOUT.rows; r++) {
    for (let c = 0; c < CARD_LAYOUT.choicesPerRow; c++) {
      const rect = CARD_LAYOUT.choiceRegion(r, c as ChoiceIndex);
      const p = d.card.mapping.toImage(cardPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      expect(dist(p, truth.choiceCenters[r]![c]!), `row ${r + 1} choice ${c + 1}`).toBeLessThanOrEqual(
        0.05 * truth.choiceWidths[r]![c]!,
      );
    }
  }
}

/** The corners used for alignment pass Corner_Validation with the top indicator confirmed (checked before decode). */
function expectValidated(d: Decoded, prepared: PreparedImage): void {
  expect(validateCorners(d.corners, prepared)).toEqual({ status: 'passed', topIndicator: 'confirmed' });
}

function expectSameContentAndProgram(card: DecodedCard, b: Bundled): void {
  expect(card.rows).toEqual(b.rows);
  expect(card.status).toBe('valid');
  expect(card.program?.instructions.map((i) => i.instruction)).toEqual(b.program);
}

/** Row 4 has the uncertain_mark state with the faint Choice uncertain; every other row is unchanged; no Program. */
function expectRow4Uncertain(card: DecodedCard, b: Bundled): void {
  const row = card.rows[FAINT_ROW]!;
  expect(row.choices.map((c) => c.classification)).toEqual(['uncertain', 'blank', 'blank', 'blank']);
  expect(row.state).toBe('uncertain_mark');
  for (let r = 0; r < 6; r++) if (r !== FAINT_ROW) expect(card.rows[r]).toEqual(b.rows[r]);
  expect(card.status).toBe('invalid');
  expect(card.program).toBeUndefined();
}

// ---------------------------------------------------------------- the matrix

describe('scanner case matrix: setup', () => {
  it('decodes both unchanged images with their truth corners to the Programs their truth files declare', () => {
    for (const stem of STEMS) {
      const b = bundled(stem);
      expect(b.card.status).toBe('valid');
      expect(b.card.program?.instructions.map((i) => i.instruction)).toEqual(b.program);
    }
    expect(bundled('sample-card').program).toEqual(['Forward', 'Repeat_Previous', 'Forward']);
    expect(bundled('corrected-card').program).toEqual(['Forward', 'Turn_Right', 'Forward']);
  });
});

const GEOMETRY_AND_LIGHT: readonly ('C1' | 'C2' | 'C3' | 'C4' | 'C5' | 'C6')[] = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'];

for (const id of GEOMETRY_AND_LIGHT) {
  describe(`${id}: ${CATCHES[id]}`, () => {
    for (const stem of STEMS) {
      caseTest(`${id} ${stem} markers`, 'Find markers aligns in printed orientation; overlays, Row_Content and Program match', async () => {
        const { result, up } = await read(id, stem, 'markers');
        const d = expectDecoded(result);
        expect(d.recoveredFromGridTaps).toBe(false);
        expect(d.notice).toBeUndefined();
        expectOverlaysOnTruth(d, up.truth);
        expectValidated(d, up.prepared);
        expectSameContentAndProgram(d.card, bundled(stem));
      });

      caseTest(`${id} ${stem} taps-indicator`, 'taps at the true corners: Corner_Validation confirms the top indicator', async () => {
        const { up } = await read(id, stem, 'taps');
        expect(validateCorners(quadOf(up.truth.corners), up.prepared)).toEqual({ status: 'passed', topIndicator: 'confirmed' });
      });

      caseTest(`${id} ${stem} taps-content`, 'taps at the true corners: overlays, Row_Content and Program match', async () => {
        const { result, up } = await read(id, stem, 'taps');
        const d = expectDecoded(result);
        expect(d.recoveredFromGridTaps).toBe(false);
        expectOverlaysOnTruth(d, up.truth);
        expectSameContentAndProgram(d.card, bundled(stem));
      });
    }

    if (id === 'C1') {
      caseTest('C1 corrected bytes named sample-card.png', 'the result follows the pixels, not the file name', async () => {
        const corrected = bundled('corrected-card');
        const loaded = await loadImageFromFile(new File([corrected.bytes], 'sample-card.png', { type: 'image/png' }));
        const truth = corrected.photo.truth;
        const viaMarkers = expectDecoded(readCard(loaded.prepared, { kind: 'find_markers' }));
        expectOverlaysOnTruth(viaMarkers, truth);
        expectSameContentAndProgram(viaMarkers.card, corrected);
        const viaTaps = expectDecoded(readCard(loaded.prepared, { kind: 'tapped_corners', corners: quadOf(truth.corners) }));
        expectSameContentAndProgram(viaTaps.card, corrected);
      });
    }
  });
}

const insidePhoto = (truth: PhotoTruth, p: XY): boolean => p.x >= 0 && p.y >= 0 && p.x <= truth.width && p.y <= truth.height;

describe(`C7: ${CATCHES.C7}`, () => {
  it('setup: the crop removes one marker entirely and keeps the other three and the Answer_Grid in the photo', async () => {
    for (const stem of STEMS) {
      const { truth } = await uploaded('C7', stem);
      const kept = CORNER_ORDER.filter((n) => markerQuad(truth, n).every((p) => insidePhoto(truth, p)));
      const gone = CORNER_ORDER.filter((n) => markerQuad(truth, n).every((p) => !insidePhoto(truth, p)));
      expect(kept).toHaveLength(3);
      expect(gone).toHaveLength(1);
      expect(answerGridCorners(truth).every((p) => insidePhoto(truth, p))).toBe(true);
    }
  });

  for (const stem of STEMS) {
    caseTest(`C7 ${stem} markers`, 'Find markers refuses: no alignment and no card', async () => {
      const { result } = await read('C7', stem, 'markers');
      expect(result.kind).toBe('markers_not_found');
    });

    caseTest(`C7 ${stem} recovery`, 'the offered recovery is possible: it does not ask to tap a square outside the photo (Requirement 3.9)', async () => {
      const { result } = await read('C7', stem, 'markers');
      expect(result.kind).toBe('markers_not_found');
      const message = result.kind === 'markers_not_found' ? result.message : '';
      expect(message).not.toMatch(/\btap\b/i);
      expect(message).toMatch(/in view/i);
    });
  }
});

describe(`C8: ${CATCHES.C8}`, () => {
  it('setup: the crop line runs through one marker, whose outer corner is outside the photo', async () => {
    for (const stem of STEMS) {
      const { truth } = await uploaded('C8', stem);
      const cut = CORNER_ORDER.filter((n) => {
        const q = markerQuad(truth, n);
        return q.some((p) => insidePhoto(truth, p)) && q.some((p) => !insidePhoto(truth, p));
      });
      expect(cut).toHaveLength(1);
      expect(insidePhoto(truth, truth.corners[CORNER_ORDER.indexOf(cut[0]!)]!)).toBe(false);
      expect(answerGridCorners(truth).every((p) => insidePhoto(truth, p))).toBe(true);
    }
  });

  for (const stem of STEMS) {
    caseTest(`C8 ${stem} markers`, 'Find markers refuses: no alignment from a marker cut by the photo edge', async () => {
      const { result } = await read('C8', stem, 'markers');
      expect(result.kind).toBe('markers_not_found');
    });
  }
});

describe(`C9: ${CATCHES.C9}`, () => {
  for (const base of ['C1', 'C4', 'C6'] as const) {
    for (const stem of STEMS) {
      caseTest(`C9 on ${base} ${stem} grid`, 'Answer_Grid taps are replaced by the detected markers; recovered overlays, Row_Content and Program match', async () => {
        const { result, up } = await read(base, stem, 'grid');
        const d = expectDecoded(result);
        expect(d.recoveredFromGridTaps).toBe(true);
        expect(d.notice).toBe(GRID_TAPS_NOTICE);
        expectOverlaysOnTruth(d, up.truth);
        expectValidated(d, up.prepared);
        expectSameContentAndProgram(d.card, bundled(stem));
      });
    }
  }
});

describe(`C10: ${CATCHES.C10}`, () => {
  const marks = [
    ['light', 'C10-light', 'C10-light-dim', 'light shading at 80 percent of paper'],
    ['scribble', 'C10-scribble', 'C10-scribble-dim', 'firm scribble across 40 percent of the width'],
  ] as const;
  for (const [mark, onC1, onC6, what] of marks) {
    for (const [lighting, id] of [['C1', onC1], ['C6', onC6]] as const) {
      for (const stem of STEMS) {
        const label = `${what} on row 4 Forward, ${lighting} lighting`;
        caseTest(`C10 ${mark} on ${lighting} ${stem} taps`, `${label}, true-corner taps: row 4 is uncertain_mark`, async () => {
          const { result, up } = await read(id, stem, 'taps');
          const d = expectDecoded(result);
          expect(d.recoveredFromGridTaps).toBe(false);
          expectOverlaysOnTruth(d, up.truth);
          expectRow4Uncertain(d.card, bundled(stem));
        });

        caseTest(`C10 ${mark} on ${lighting} ${stem} markers`, `${label}, Find markers: aligned, row 4 is uncertain_mark`, async () => {
          const { result, up } = await read(id, stem, 'markers');
          const d = expectDecoded(result);
          expect(d.notice).toBeUndefined();
          expectOverlaysOnTruth(d, up.truth);
          expectRow4Uncertain(d.card, bundled(stem));
        });

        caseTest(`C10 ${mark} on ${lighting} ${stem} grid`, `${label}, Answer_Grid taps: recovered, row 4 still uncertain_mark`, async () => {
          const { result, up } = await read(id, stem, 'grid');
          const d = expectDecoded(result);
          expect(d.recoveredFromGridTaps).toBe(true);
          expect(d.notice).toBe(GRID_TAPS_NOTICE);
          expectOverlaysOnTruth(d, up.truth);
          expectValidated(d, up.prepared);
          expectRow4Uncertain(d.card, bundled(stem));
        });
      }
    }
  }
});

// ---------------------------------------------------------------- no file name or expected answer in any decision

/** Everything observable about a read: the result with the mapping replaced by 25 mapped probe points. */
function readSnapshot(result: ReadCardResult) {
  if (result.kind !== 'decoded') return result;
  const probes: number[] = [];
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 4; j++) {
      const p = result.card.mapping.toImage(cardPoint(i / 4, j / 4));
      probes.push(p.x, p.y);
    }
  }
  const { mapping: _mapping, ...card } = result.card;
  return { ...result, card, probes };
}

const programOf = (result: ReadCardResult): Instruction[] | string =>
  result.kind === 'decoded' && result.card.status === 'valid'
    ? result.card.program.instructions.map((i) => i.instruction)
    : `no Program (${result.kind})`;

describe('no file name or expected answer reaches findMarkers, validateCorners, or decode (Requirements 7.3, 18.24)', () => {
  it('the detector, the validation, and the decoder take only pixels and corners (checked by the type checker)', () => {
    expectTypeOf(findMarkers).parameters.toEqualTypeOf<[PreparedImage]>();
    expectTypeOf(decode).parameters.toEqualTypeOf<[PreparedImage, AlignmentInputs]>();
    expectTypeOf<Parameters<ReadCardDeps['findMarkers']>>().toEqualTypeOf<[PreparedImage]>();
    expectTypeOf<Parameters<ReadCardDeps['validate']>>().toEqualTypeOf<[Quad<OriginalPoint>, PreparedImage]>();
    expectTypeOf<Parameters<ReadCardDeps['decode']>>().toEqualTypeOf<[PreparedImage, AlignmentInputs]>();
    expectTypeOf<keyof PreparedImage>().toEqualTypeOf<'original' | 'working' | 'scale'>();
    expectTypeOf<keyof AlignmentInputs>().toEqualTypeOf<'corners'>();
    expect([findMarkers.length, decode.length, validateCorners.length]).toEqual([1, 2, 2]);
  });

  it('readCard passes each step only the PreparedImage and corner numbers, for every kind of read', async () => {
    const sample = bundled('sample-card');
    const loaded = await loadImageFromFile(new File([sample.bytes], 'corrected-card.png', { type: 'image/png' }));
    expect(Object.keys(loaded.prepared).sort()).toEqual(['original', 'scale', 'working']);
    const args: unknown[] = [];
    const deps: ReadCardDeps = {
      findMarkers: (img) => {
        args.push(img);
        return findMarkers(img);
      },
      validate: (corners, img): CornerValidationResult => {
        args.push(corners, img);
        return validateCorners(corners, img);
      },
      decode: (img, inputs) => {
        args.push(img, inputs);
        return decode(img, inputs);
      },
    };
    const truth = sample.photo.truth;
    const requests: ReadRequest[] = [
      { kind: 'find_markers' },
      { kind: 'tapped_corners', corners: quadOf(truth.corners) },
      { kind: 'tapped_corners', corners: quadOf(answerGridCorners(truth, GRID_TAP_OFFSETS_MM)) },
    ];
    for (const request of requests) {
      expect(programOf(readCard(loaded.prepared, request, deps))).toEqual(sample.program);
    }
    const isPoint = (p: unknown): boolean =>
      typeof p === 'object' && p !== null && Object.keys(p).sort().join() === 'x,y' && Object.values(p).every(Number.isFinite);
    for (const a of args) {
      if (a === loaded.prepared) continue;
      const corners = Array.isArray(a) ? a : (a as AlignmentInputs).corners;
      if (!Array.isArray(a)) expect(Object.keys(a as object)).toEqual(['corners']);
      expect(corners).toHaveLength(4);
      expect(corners.every(isPoint)).toBe(true);
    }
    expect(args.filter((a) => a === loaded.prepared).length).toBeGreaterThan(0);
  });

  it('renamed and swapped uploads give the answers of their own pixels, by Find markers, taps, and grid taps', async () => {
    const cases: [Stem, string][] = [
      ['sample-card', 'corrected-card.png'],
      ['corrected-card', 'sample-card.png'],
    ];
    for (const [stem, name] of cases) {
      const b = bundled(stem);
      const truth = b.photo.truth;
      const loaded = await loadImageFromFile(new File([b.bytes], name, { type: 'image/png' }));
      expect(programOf(readCard(loaded.prepared, { kind: 'find_markers' }))).toEqual(b.program);
      expect(programOf(readCard(loaded.prepared, { kind: 'tapped_corners', corners: quadOf(truth.corners) }))).toEqual(b.program);
      const grid = readCard(loaded.prepared, { kind: 'tapped_corners', corners: quadOf(answerGridCorners(truth, GRID_TAP_OFFSETS_MM)) });
      expect(grid.kind === 'decoded' && grid.recoveredFromGridTaps).toBe(true);
      expect(programOf(grid)).toEqual(b.program);
    }
    // A dim variant of the sample card, uploaded under the corrected card's file name.
    const dimSample = await uploaded('C6', 'sample-card');
    const renamed = await loadImageFromFile(new File([dimSample.bytes], 'corrected-card.png', { type: 'image/png' }));
    expect(programOf(readCard(renamed.prepared, { kind: 'find_markers' }))).toEqual(bundled('sample-card').program);
  });

  it('reads identical pixels identically: two loads of the same bytes give equal results (Requirement 5.13)', async () => {
    for (const [id, stem] of [['C4', 'sample-card'], ['C6', 'corrected-card'], ['C10-light-dim', 'sample-card']] as const) {
      const up = await uploaded(id, stem);
      const again = await loadImageFromFile(new File([up.bytes], 'again.png', { type: 'image/png' }));
      const grid: ReadRequest = { kind: 'tapped_corners', corners: quadOf(answerGridCorners(up.truth, GRID_TAP_OFFSETS_MM)) };
      for (const request of [{ kind: 'find_markers' } as const, grid]) {
        const first = readSnapshot(readCard(up.prepared, request));
        expect(first.kind).toBe('decoded');
        expect(readSnapshot(readCard(again.prepared, request))).toEqual(first);
      }
    }
  });
});

describe('scanner case matrix: bookkeeping', () => {
  it('every observed failure names a registered case', () => {
    expect(Object.keys(OBSERVED_FAILURES).filter((id) => !registered.has(id))).toEqual([]);
  });
});
