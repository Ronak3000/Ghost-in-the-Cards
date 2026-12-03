// Unit tests for readCard: the read decisions moved from App.tsx (task 10.15), and the Answer_Grid recovery of
// Requirements 4.23 to 4.25 (task 10.16), with real images and with injected steps.

import { describe, expect, it, vi } from 'vitest';
import { CARD_LAYOUT } from '../card/cardLayout';
import type { CornerValidationResult } from '../decode/cornerValidation';
import { findMarkers, tapsEncloseGrid } from '../decode/findMarkers';
import { prepareImage } from '../image/scale';
import { fixtureTruth } from '../testing/appHarness';
import { inflate, readDemoFile } from '../testing/nodeFiles';
import { decodePng } from '../testing/pngDecoder';
import { originalPoint, originalSize } from '../types';
import type { AlignmentInputs, DecodedCard, OriginalPoint, PreparedImage, Quad, ScaleFactor } from '../types';
import { submitCorners, TOP_INDICATOR_NOTICE } from './cornerFlow';
import { GRID_TAPS_NOTICE, MARKERS_NOT_FOUND_MESSAGE, readCard, type ReadCardDeps } from './readCard';

const prepared = (stem: 'sample-card' | 'corrected-card'): PreparedImage =>
  prepareImage(decodePng(readDemoFile(`${stem}.png`), inflate));

const sample = prepared('sample-card');
const corrected = prepared('corrected-card');
const quad = (pts: readonly (readonly [number, number])[]): Quad<OriginalPoint> =>
  pts.map(([x, y]) => originalPoint(x, y)) as Quad<OriginalPoint>;

describe('readCard', () => {
  it('Find markers: aligns to the detected markers, as submitCorners would with them', () => {
    const markers = findMarkers(sample)!;
    const result = readCard(sample, { kind: 'find_markers' });
    expect(result.kind).toBe('decoded');
    if (result.kind !== 'decoded') return;
    expect(result.corners).toEqual(markers);
    expect(result.notice).toBeUndefined();
    expect(result.recoveredFromGridTaps).toBe(false);
    const direct = submitCorners(sample, markers);
    expect(direct.kind === 'decoded' && direct.card.rows).toEqual(result.card.rows);
  });

  it('Find markers: no markers gives the not-found message and no card', () => {
    const white = prepareImage({ width: 400, height: 300, data: new Uint8ClampedArray(400 * 300 * 4).fill(255) });
    expect(readCard(white, { kind: 'find_markers' })).toEqual({ kind: 'markers_not_found', message: MARKERS_NOT_FOUND_MESSAGE });
  });

  it('taps: passes a Corner_Rejection through with its message and "Start here" point', () => {
    const c = fixtureTruth('sample-card').corners;
    const result = readCard(sample, { kind: 'tapped_corners', corners: [c[1]!, c[2]!, c[3]!, c[0]!] });
    expect(result.kind).toBe('rejected');
    if (result.kind !== 'rejected') return;
    expect(result.reason).toBe('wrong_start_corner');
    expect(result.message).toContain('wrong corner');
    expect(result.startFrom?.point).toEqual(c[0]);
  });

  it('taps around the answer boxes: replaced by the detected markers, with the notice', () => {
    const taps = quad([[310, 460], [942, 390], [992, 880], [370, 956]]);
    const result = readCard(corrected, { kind: 'tapped_corners', corners: taps });
    expect(result.kind).toBe('decoded');
    if (result.kind !== 'decoded') return;
    expect(result.recoveredFromGridTaps).toBe(true);
    expect(result.notice).toBe(GRID_TAPS_NOTICE);
    expect(result.corners).toEqual(findMarkers(corrected));
    expect(result.card.program?.instructions.map((i) => i.instruction)).toEqual(['Forward', 'Turn_Right', 'Forward']);
  });

  it('taps elsewhere that decode to an invalid card are kept, with the top-indicator notice', () => {
    const taps = quad([[300, 300], [900, 300], [900, 900], [300, 900]]);
    const result = readCard(corrected, { kind: 'tapped_corners', corners: taps });
    expect(result.kind).toBe('decoded');
    if (result.kind !== 'decoded') return;
    expect(result.recoveredFromGridTaps).toBe(false);
    expect(result.corners).toEqual(taps);
    expect(result.notice).toBe(TOP_INDICATOR_NOTICE);
    expect(result.card.status).toBe('invalid');
  });
});

// ---------------------------------------------------------------- injected steps (Requirements 4.15, 4.23 to 4.25)

const image = {
  original: originalSize(1000, 800),
  working: { width: 1, height: 1, data: new Uint8ClampedArray(4) },
  scale: { scaleX: 1, scaleY: 1 } as ScaleFactor,
} as PreparedImage;

/** Detected markers of an upright card: card (u, v) sits at (100 + 800 u, 100 + 600 v). */
const MARKERS = quad([[100, 100], [900, 100], [900, 700], [100, 700]]);
const onCard = (u: number, v: number): OriginalPoint => originalPoint(100 + 800 * u, 100 + 600 * v);

/** Taps 0.01 of the Scan_Area side (1.7 mm) from each outer Answer_Grid corner of MARKERS, inside the 0.055 limit. */
function gridTaps(): Quad<OriginalPoint> {
  const first = CARD_LAYOUT.choiceRegion(0, 0);
  const last = CARD_LAYOUT.choiceRegion(5, 3);
  const [l, t, r, b] = [first.x, first.y, last.x + last.width, last.y + last.height];
  return [onCard(l + 0.01, t - 0.01), onCard(r - 0.01, t - 0.01), onCard(r + 0.01, b + 0.01), onCard(l - 0.01, b + 0.01)];
}

const PASSED: CornerValidationResult = { status: 'passed', topIndicator: 'confirmed' };
const fakeCard = (label: string, status: 'valid' | 'invalid'): DecodedCard =>
  ({ label, status, rows: [], mapping: {} }) as unknown as DecodedCard;
const MARKER_CARD = fakeCard('decoded from the markers', 'valid');
const TAP_CARD_VALID = fakeCard('decoded from the taps: valid, wrong Program', 'valid');
const TAP_CARD_PROBLEM = fakeCard('decoded from the taps: row 4 uncertain_mark', 'invalid');

const same = (a: Quad<OriginalPoint>, b: Quad<OriginalPoint>): boolean => a.every((p, i) => p.x === b[i]!.x && p.y === b[i]!.y);

/**
 * Injected steps. `validate` answers MARKERS with `markerCheck` and every other corner set with `tapCheck`; `decode`
 * returns MARKER_CARD for MARKERS and `tapCard` otherwise. Every decode call is checked against the validations made
 * so far: a corner set that was not validated as passed must never reach decode (Requirement 4.15).
 */
function steps(o: {
  markers: Quad<OriginalPoint> | undefined;
  tapCheck: CornerValidationResult;
  tapCard?: DecodedCard;
  markerCheck?: CornerValidationResult;
}) {
  const passedSets: Quad<OriginalPoint>[] = [];
  const validate = vi.fn((corners: Quad<OriginalPoint>, _image: PreparedImage): CornerValidationResult => {
    const r = same(corners, MARKERS) ? (o.markerCheck ?? PASSED) : o.tapCheck;
    if (r.status === 'passed') passedSets.push(corners);
    return r;
  });
  const decode = vi.fn((_image: PreparedImage, inputs: AlignmentInputs): DecodedCard => {
    expect(passedSets.some((c) => same(c, inputs.corners)), 'decode received a corner set that did not pass validation').toBe(true);
    return same(inputs.corners, MARKERS) ? MARKER_CARD : (o.tapCard ?? TAP_CARD_PROBLEM);
  });
  const find = vi.fn((_image: PreparedImage) => o.markers);
  const deps: ReadCardDeps = { validate, decode, findMarkers: find };
  return { deps, validate, decode, find };
}

const decodedCorners = (decode: ReturnType<typeof steps>['decode']): Quad<OriginalPoint>[] =>
  decode.mock.calls.map(([, inputs]) => inputs.corners);

describe('readCard with injected steps: Answer_Grid recovery', () => {
  it('the test taps match the Answer_Grid of the markers, and the true corners do not', () => {
    expect(tapsEncloseGrid(gridTaps(), MARKERS)).toBe(true);
    expect(tapsEncloseGrid(MARKERS, MARKERS)).toBe(false);
    // Markers that give no mapping never match (no exception).
    expect(tapsEncloseGrid(gridTaps(), quad([[500, 400], [500, 400], [500, 400], [500, 400]]))).toBe(false);
  });

  it('recovers grid taps that Corner_Validation rejects as a wrong start: the markers are validated, then decoded', () => {
    const wrongStart: CornerValidationResult = {
      status: 'rejected',
      reason: 'wrong_start_corner',
      startFrom: { tappedIndex: 2, point: gridTaps()[2] },
    };
    const s = steps({ markers: MARKERS, tapCheck: wrongStart });
    const result = readCard(image, { kind: 'tapped_corners', corners: gridTaps() }, s.deps);
    expect(result).toEqual({ kind: 'decoded', card: MARKER_CARD, corners: MARKERS, notice: GRID_TAPS_NOTICE, recoveredFromGridTaps: true });
    expect(s.validate).toHaveBeenCalledWith(MARKERS, image); // Requirement 4.25
    expect(s.validate.mock.invocationCallOrder[0]!).toBeLessThan(s.decode.mock.invocationCallOrder[0]!);
    expect(decodedCorners(s.decode)).toEqual([MARKERS]);
  });

  it('recovers grid taps that would decode to a valid card with the wrong Program', () => {
    const s = steps({ markers: MARKERS, tapCheck: PASSED, tapCard: TAP_CARD_VALID });
    const result = readCard(image, { kind: 'tapped_corners', corners: gridTaps() }, s.deps);
    expect(result.kind === 'decoded' && result.card).toBe(MARKER_CARD);
    expect(result.kind === 'decoded' && result.recoveredFromGridTaps).toBe(true);
    expect(result.kind === 'decoded' && result.notice).toBe(GRID_TAPS_NOTICE);
    expect(decodedCorners(s.decode)).toEqual([MARKERS]);
  });

  it('keeps correct taps on a card with a real problem, and shows the problem', () => {
    const taps = quad([[101, 99], [899, 101], [901, 699], [99, 701]]); // the outer marker corners, about 1 px off
    const s = steps({ markers: MARKERS, tapCheck: PASSED, tapCard: TAP_CARD_PROBLEM });
    const result = readCard(image, { kind: 'tapped_corners', corners: taps }, s.deps);
    expect(result).toEqual({ kind: 'decoded', card: TAP_CARD_PROBLEM, corners: taps, notice: undefined, recoveredFromGridTaps: false });
    expect(decodedCorners(s.decode)).toEqual([taps]);
  });

  it('keeps taps that do not match the grid: a rejection stays a rejection, and nothing is decoded', () => {
    const taps = quad([[350, 300], [650, 300], [650, 500], [350, 500]]); // well inside the answer boxes
    const s = steps({ markers: MARKERS, tapCheck: { status: 'rejected', reason: 'out_of_order_corners' } });
    const result = readCard(image, { kind: 'tapped_corners', corners: taps }, s.deps);
    expect(result.kind).toBe('rejected');
    expect(result.kind === 'rejected' && result.reason).toBe('out_of_order_corners');
    expect(s.decode).not.toHaveBeenCalled();
  });

  it('keeps taps that do not match the grid and decode to a card with a problem, with the top-indicator notice', () => {
    const taps = quad([[350, 300], [650, 300], [650, 500], [350, 500]]);
    const s = steps({ markers: MARKERS, tapCheck: { status: 'passed', topIndicator: 'indeterminate' } });
    const result = readCard(image, { kind: 'tapped_corners', corners: taps }, s.deps);
    expect(result).toEqual({ kind: 'decoded', card: TAP_CARD_PROBLEM, corners: taps, notice: TOP_INDICATOR_NOTICE, recoveredFromGridTaps: false });
  });

  it('keeps the grid taps when no markers are found', () => {
    const wrongStart: CornerValidationResult = {
      status: 'rejected',
      reason: 'wrong_start_corner',
      startFrom: { tappedIndex: 1, point: gridTaps()[1] },
    };
    const s = steps({ markers: undefined, tapCheck: wrongStart });
    const result = readCard(image, { kind: 'tapped_corners', corners: gridTaps() }, s.deps);
    expect(result.kind).toBe('rejected');
    expect(result.kind === 'rejected' && result.startFrom?.point).toEqual(gridTaps()[1]);
    expect(s.decode).not.toHaveBeenCalled();

    const passing = steps({ markers: undefined, tapCheck: PASSED, tapCard: TAP_CARD_VALID });
    const kept = readCard(image, { kind: 'tapped_corners', corners: gridTaps() }, passing.deps);
    expect(kept).toEqual({ kind: 'decoded', card: TAP_CARD_VALID, corners: gridTaps(), notice: undefined, recoveredFromGridTaps: false });
  });

  it('does not use detected markers that fail Corner_Validation; the taps are read instead', () => {
    const s = steps({ markers: MARKERS, markerCheck: { status: 'rejected', reason: 'crossed_corners' }, tapCheck: PASSED });
    const result = readCard(image, { kind: 'tapped_corners', corners: gridTaps() }, s.deps);
    expect(result.kind === 'decoded' && result.recoveredFromGridTaps).toBe(false);
    expect(result.kind === 'decoded' && result.card).toBe(TAP_CARD_PROBLEM);
    expect(decodedCorners(s.decode)).toEqual([gridTaps()]);
  });

  it('Find markers: no markers gives the message and calls neither validation nor decode', () => {
    const s = steps({ markers: undefined, tapCheck: PASSED });
    expect(readCard(image, { kind: 'find_markers' }, s.deps)).toEqual({ kind: 'markers_not_found', message: MARKERS_NOT_FOUND_MESSAGE });
    expect(s.validate).not.toHaveBeenCalled();
    expect(s.decode).not.toHaveBeenCalled();
  });

  it('Find markers: validates the detected corners, then decodes them, with no recovery notice', () => {
    const s = steps({ markers: MARKERS, tapCheck: PASSED });
    const result = readCard(image, { kind: 'find_markers' }, s.deps);
    expect(result).toEqual({ kind: 'decoded', card: MARKER_CARD, corners: MARKERS, notice: undefined, recoveredFromGridTaps: false });
    expect(s.validate).toHaveBeenCalledTimes(1);
    expect(decodedCorners(s.decode)).toEqual([MARKERS]);
  });
});
