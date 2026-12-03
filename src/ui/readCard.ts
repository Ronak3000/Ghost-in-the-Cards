// Read decisions of the corner screen (Requirements 3.7, 4.5, 4.15, 4.22, 4.23, 4.24, 4.25). Pure.
// Moved from src/App.tsx in task 10.15: "Find markers and read card" and "Read card" with four tapped corners.
// App.tsx renders the result.
//
// Input is the PreparedImage and, for taps, the four corners in original pixels. Nothing here knows the file name,
// the Input_Source, or an expected answer. Every corner set goes through validateCorners before decode, so a
// rejected corner set never reaches decode (4.15).
//
// Answer_Grid recovery (task 10.16, Requirement 4.23): when four markers are detected and the taps lie on the
// Answer_Grid corners of those markers, the card is aligned to the markers, whatever validateCorners or decode
// would say about the taps. The markers are validated before decode (4.25). In every other case the taps are kept
// (4.24), so the recovery never hides a Corner_Rejection or a Card_Reading_Problem.

import { validateCorners } from '../decode/cornerValidation';
import { decode } from '../decode/decoder';
import { findMarkers, tapsEncloseGrid } from '../decode/findMarkers';
import type { DecodedCard, OriginalPoint, PreparedImage, Quad } from '../types';
import { submitCorners, type CornerFlowDeps, type CornerRejectionReason, type CornerStartFrom, type CornerSubmission } from './cornerFlow';

/** Shown on the corner screen when "Find markers and read card" finds no usable set of four markers. */
export const MARKERS_NOT_FOUND_MESSAGE =
  'Could not confirm all four black squares and the top bar. Tap the outside tip of each square, starting at the top left and going clockwise.';

/** Shown on the results screen after the taps outlined the answer boxes and the detected markers were used. */
export const GRID_TAPS_NOTICE =
  'Your taps outlined the answer boxes. The scanner aligned to the four black squares around them.';

export type ReadRequest =
  | { readonly kind: 'find_markers' }
  | { readonly kind: 'tapped_corners'; readonly corners: Quad<OriginalPoint> };

export type ReadCardResult =
  /** Find markers found no usable set of four markers. Stay on the corner screen with the message. */
  | { kind: 'markers_not_found'; message: string }
  /** Corner_Validation rejected the corners. Stay on the corner screen; keep the photo and the taps. */
  | { kind: 'rejected'; reason: CornerRejectionReason; message: string; startFrom?: CornerStartFrom }
  | {
      kind: 'decoded';
      card: DecodedCard;
      /** The corners the card was aligned to, drawn on the photo: the detected markers after a recovery. */
      corners: Quad<OriginalPoint>;
      /** Non-blocking notice: the top-indicator notice, or GRID_TAPS_NOTICE after a recovery. */
      notice?: string;
      /** True when the taps were replaced by the detected markers (GRID_TAPS_NOTICE). */
      recoveredFromGridTaps: boolean;
    };

/** The steps readCard runs. Tests inject their own; the app uses the real ones. */
export interface ReadCardDeps extends CornerFlowDeps {
  findMarkers: (image: PreparedImage) => Quad<OriginalPoint> | undefined;
}

const defaultDeps: ReadCardDeps = { validate: validateCorners, decode, findMarkers };

export function readCard(prepared: PreparedImage, request: ReadRequest, deps: Partial<ReadCardDeps> = {}): ReadCardResult {
  const d: ReadCardDeps = { ...defaultDeps, ...deps };
  const flow: CornerFlowDeps = { validate: d.validate, decode: d.decode };
  if (request.kind === 'find_markers') {
    const markers = d.findMarkers(prepared);
    if (!markers) return { kind: 'markers_not_found', message: MARKERS_NOT_FOUND_MESSAGE };
    return fromSubmission(submitCorners(prepared, markers, flow), markers);
  }
  const taps = request.corners;
  const recovered = recoverFromGridTaps(prepared, taps, d);
  if (recovered) return recovered;
  return fromSubmission(submitCorners(prepared, taps, flow), taps);
}

/**
 * Requirement 4.23: the taps match the Answer_Grid of four detected markers. Then the markers are validated (4.25)
 * and, when they pass with the top indicator confirmed, decoded instead of the taps. The taps themselves are never
 * validated or decoded on this path. Undefined when the condition does not hold, so the caller keeps the taps (4.24).
 */
function recoverFromGridTaps(prepared: PreparedImage, taps: Quad<OriginalPoint>, d: ReadCardDeps): ReadCardResult | undefined {
  const markers = d.findMarkers(prepared);
  if (markers === undefined || !tapsEncloseGrid(taps, markers)) return undefined;
  const check = d.validate(markers, prepared);
  if (check.status !== 'passed' || check.topIndicator !== 'confirmed') return undefined;
  return {
    kind: 'decoded',
    card: d.decode(prepared, { corners: markers }),
    corners: markers,
    notice: GRID_TAPS_NOTICE,
    recoveredFromGridTaps: true,
  };
}

function fromSubmission(result: CornerSubmission, corners: Quad<OriginalPoint>): ReadCardResult {
  if (result.kind === 'rejected') {
    return { kind: 'rejected', reason: result.reason, message: result.message, startFrom: result.startFrom };
  }
  return { kind: 'decoded', card: result.card, corners, notice: result.notice, recoveredFromGridTaps: false };
}
