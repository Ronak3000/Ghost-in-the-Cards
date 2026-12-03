// Task 10.9: the bundled demo pair, decoded from the REAL PNG files in public/demo/ through the single
// decode(), with corners taken from each fixture's own ground truth (Requirements 7.2, 7.3, 7.5, 7.8,
// 7.9, 7.10, 11.6, 18.5). Decoding PNGs uses the local decoder in src/testing/pngDecoder.ts.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { CARD_LAYOUT, CHOICE_ORDER, type CornerName } from '../card/cardLayout';
import { loadImageFromFile, loadImageFromUrl } from '../image/loadImage';
import { prepareImage, type RawPixels } from '../image/scale';
import { deflate, inflate, readDemoFile } from '../testing/nodeFiles';
import { decodePng } from '../testing/pngDecoder';
import { encodeGrayPng } from '../testing/pngEncoder';
import { cardPoint, originalPoint } from '../types';
import type { AlignmentInputs, DecodedCard, Instruction, OriginalPoint, PreparedImage, Quad, RowContent } from '../types';
import { decode } from './decoder';
import { findMarkers } from './findMarkers';

interface Truth {
  width: number;
  height: number;
  markedChoicePerRow: (Instruction | null)[];
  corners: { x: number; y: number }[];
  choiceCenters: { x: number; y: number }[][];
  choiceWidths: number[][];
}

const CORNER_NAMES: CornerName[] = ['top_left', 'top_right', 'bottom_right', 'bottom_left'];

interface Fixture {
  bytes: Uint8Array<ArrayBuffer>;
  pixels: RawPixels;
  prepared: PreparedImage;
  truth: Truth;
  inputs: AlignmentInputs;
  card: DecodedCard;
}

function loadFixture(stem: string): Fixture {
  const bytes = readDemoFile(`${stem}.png`);
  const pixels = decodePng(bytes, inflate);
  const truth = JSON.parse(new TextDecoder().decode(readDemoFile(`${stem}.truth.json`))) as Truth;
  const prepared = prepareImage(pixels);
  const inputs: AlignmentInputs = {
    corners: truth.corners.map((c) => originalPoint(c.x, c.y)) as Quad<OriginalPoint>,
  };
  return { bytes, pixels, prepared, truth, inputs, card: decode(prepared, inputs) };
}

const sample = loadFixture('sample-card');
const corrected = loadFixture('corrected-card');

const programOf = (f: Fixture): string[] =>
  f.card.status === 'valid' ? f.card.program.instructions.map((i) => i.instruction) : ['<invalid>'];

/** Mapping-free view of a card (RowContent only). */
const rowContent = (c: DecodedCard): RowContent => ({ rows: c.rows });

/** Everything observable about a DecodedCard; the mapping is compared by what it computes. */
function snapshot(c: DecodedCard) {
  const probes: number[][] = [];
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 4; j++) {
      const p = c.mapping.toImage(cardPoint(i / 4, j / 4));
      probes.push([p.x, p.y]);
    }
  }
  return { status: c.status, program: c.program, rows: c.rows, probes };
}

describe('bundled demo pair: decoding the real PNG files', () => {
  it('requires all four registration squares before offering automatic alignment', () => {
    const pixels = { ...corrected.pixels, data: corrected.pixels.data.slice() };
    const corner = corrected.truth.corners[0]!;
    // Erase a patch covering the upper-left marker while leaving the top bar and marks intact.
    for (let y = Math.floor(corner.y) - 15; y < corner.y + 65; y++) {
      const start = (y * pixels.width + Math.floor(corner.x) - 15) * 4;
      pixels.data.fill(255, start, start + 80 * 4);
    }
    expect(findMarkers(prepareImage(pixels))).toBeUndefined();
  });
  it('reads the real files at the size the ground truth declares', () => {
    for (const f of [sample, corrected]) {
      expect(f.pixels.width).toBe(f.truth.width);
      expect(f.pixels.height).toBe(f.truth.height);
      expect(f.truth.corners).toHaveLength(4);
      expect(f.truth.choiceCenters).toHaveLength(6);
    }
  });

  it('decodes the Sample_Card to Forward, Repeat_Previous, Forward', () => {
    expect(sample.card.status).toBe('valid');
    expect(programOf(sample)).toEqual(['Forward', 'Repeat_Previous', 'Forward']);
    expect(sample.card.program?.instructions.map((i) => i.sourceRow)).toEqual([1, 2, 3]);
  });

  it('decodes the Corrected_Card to Forward, Turn_Right, Forward', () => {
    expect(corrected.card.status).toBe('valid');
    expect(programOf(corrected)).toEqual(['Forward', 'Turn_Right', 'Forward']);
    expect(corrected.card.program?.instructions.map((i) => i.sourceRow)).toEqual([1, 2, 3]);
  });

  it('reads the same marked Choice per row as each ground truth declares', () => {
    for (const f of [sample, corrected]) {
      f.card.rows.forEach((row, r) => {
        const expected = f.truth.markedChoicePerRow[r] ?? null;
        expect(row.state).toBe(expected === null ? 'blank' : 'valid');
        expect(row.instruction ?? null).toBe(expected);
        row.choices.forEach((c, k) => {
          expect(c.instruction).toBe(CHOICE_ORDER[k]);
          expect(c.classification).toBe(expected === c.instruction ? 'marked' : 'blank');
        });
      });
    }
  });

  it('gives identical RowContent for rows 1, 3, 4 to 6, and different RowContent only in row 2', () => {
    const a = rowContent(sample.card).rows;
    const b = rowContent(corrected.card).rows;
    for (const r of [0, 2, 3, 4, 5]) expect(b[r]).toEqual(a[r]);
    expect(b[1]).not.toEqual(a[1]);
    expect(a[1]!.instruction).toBe('Repeat_Previous');
    expect(b[1]!.instruction).toBe('Turn_Right');
  });
});

describe('bundled demo pair: alignment against each photograph\'s own ground truth', () => {
  // Tolerance: 5% of the ground-truth Choice width, in original pixels, per Choice.
  for (const [name, f] of [
    ['sample-card', sample],
    ['corrected-card', corrected],
  ] as const) {
    it(`${name}: mapped corners and all 24 Choice centers are within 5% of Choice width`, () => {
      const widths = f.truth.choiceWidths.flat();
      const minWidth = Math.min(...widths);
      expect(widths).toHaveLength(24);

      CORNER_NAMES.forEach((cn, i) => {
        const p = f.card.mapping.toImage(CARD_LAYOUT.alignmentPoint(cn));
        const t = f.truth.corners[i]!;
        expect(Math.hypot(p.x - t.x, p.y - t.y)).toBeLessThanOrEqual(0.05 * minWidth);
      });

      let checked = 0;
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 4; c++) {
          const rect = CARD_LAYOUT.choiceRegion(r as 0, c as 0);
          const p = f.card.mapping.toImage(cardPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
          const t = f.truth.choiceCenters[r]![c]!;
          expect(Math.hypot(p.x - t.x, p.y - t.y)).toBeLessThanOrEqual(0.05 * f.truth.choiceWidths[r]![c]!);
          checked++;
        }
      }
      expect(checked).toBe(24);
    });
  }
});

// ---- Asset versus upload -------------------------------------------------------------------------------
// There is no browser image decoder in Node. These tests stub `createImageBitmap` and the canvas used by
// loadImageFromBlob with the local PNG decoder, then drive the REAL loadImageFromUrl (fetch mock) and
// loadImageFromFile (File) code paths. They prove both paths hand identical bytes to the shared
// loadImageFromBlob and that identical pixels plus identical corners decode identically. They do not prove
// that a real browser decodes the PNG to the same pixels for both paths.

function sameBytes(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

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

describe('Sample_Card as a fetched asset and as an uploaded file', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads identical bytes through the shared path and decodes to identical DecodedCards', async () => {
    const seen: Uint8Array[] = [];
    stubBrowserDecoding(seen);

    const fetchFn = (async () =>
      new Response(sample.bytes, { status: 200, headers: { 'content-type': 'image/png' } })) as typeof fetch;
    const asAsset = await loadImageFromUrl('/demo/sample-card.png', fetchFn);
    const file = new File([sample.bytes], 'sample-card.png', { type: 'image/png' });
    const asUpload = await loadImageFromFile(file);

    expect(seen).toHaveLength(2);
    expect(sameBytes(seen[0]!, sample.bytes)).toBe(true);
    expect(sameBytes(seen[1]!, seen[0]!)).toBe(true);

    expect(asAsset.prepared.original).toEqual(asUpload.prepared.original);
    expect(asAsset.prepared.scale).toEqual(asUpload.prepared.scale);
    expect(sameBytes(asAsset.prepared.working.data, asUpload.prepared.working.data)).toBe(true);

    const fromAsset = decode(asAsset.prepared, sample.inputs);
    const fromUpload = decode(asUpload.prepared, sample.inputs);
    expect(snapshot(fromAsset)).toEqual(snapshot(fromUpload));
    expect(snapshot(fromAsset)).toEqual(snapshot(sample.card));
    expect(fromAsset.program?.instructions.map((i) => i.instruction)).toEqual([
      'Forward',
      'Repeat_Previous',
      'Forward',
    ]);
  });

  it('decodes identically when the same pixels arrive as a re-encoded file and as the original asset', async () => {
    // A re-encoded file (the bytes may or may not differ) with identical pixels gives the identical card.
    const seen: Uint8Array[] = [];
    stubBrowserDecoding(seen);
    const reencoded = encodeGrayPng(sample.pixels, deflate);
    const upload = await loadImageFromFile(new File([reencoded as BlobPart], 'upload.png', { type: 'image/png' }));
    expect(snapshot(decode(upload.prepared, sample.inputs))).toEqual(snapshot(sample.card));
  });
});
