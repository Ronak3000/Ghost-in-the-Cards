// Corner submission flow (Requirements 4.5, 4.14 to 4.18, 4.20 to 4.22, 5.12).
// Pure: runs Corner_Validation, then (only on `passed`) the Decoder. A rejected corner set never reaches `decode`.
// It reads the PreparedImage and never writes to it, so the original photograph stays unmodified.

import { decode } from '../decode/decoder';
import { validateCorners, type CornerValidationResult } from '../decode/cornerValidation';
import type { AlignmentInputs, DecodedCard, OriginalPoint, PreparedImage, Quad } from '../types';

export type CornerRejectionReason =
  | 'duplicate_corners'
  | 'nearly_collinear_corners'
  | 'crossed_corners'
  | 'out_of_order_corners'
  | 'wrong_start_corner';

/** Retry actions the UI offers after a rejection. Each must work by keyboard and by pointer. */
export const CORNER_RETRY_ACTIONS = ['undo_last_corner', 'restart_corners'] as const;
export type CornerRetryAction = (typeof CORNER_RETRY_ACTIONS)[number];

export const TOP_INDICATOR_NOTICE =
  'The top indicator could not be confirmed, so the app could not check that you started at the right corner. Reading continues. If the results look wrong, restart and tap the corners again, starting at the top-left.';

export interface CornerFlowDeps {
  validate: (corners: Quad<OriginalPoint>, image: PreparedImage) => CornerValidationResult;
  decode: (image: PreparedImage, alignmentInputs: AlignmentInputs) => DecodedCard;
}

export interface CornerStartFrom {
  /** Index (1 to 3) into the tapped corners of the corner that should have been tapped first. */
  tappedIndex: 1 | 2 | 3;
  point: OriginalPoint;
  /** Label for the marker drawn on the photograph. */
  label: 'Start here';
}

export type CornerSubmission =
  | {
      kind: 'rejected';
      reason: CornerRejectionReason;
      message: string;
      startFrom?: CornerStartFrom;
      actions: readonly CornerRetryAction[];
    }
  | { kind: 'decoded'; card: DecodedCard; notice?: string };

const ORDINAL = { 1: 'second', 2: 'third', 3: 'fourth' } as const;

const RETRY_HINT = 'Undo the last corner or restart, then tap the four corners again.';

/** Plain-language message for a rejection reason. */
export function cornerRejectionMessage(reason: CornerRejectionReason, tappedIndex?: 1 | 2 | 3): string {
  switch (reason) {
    case 'duplicate_corners':
      return `Two of the corners you tapped are in almost the same place. Each of the four corners needs its own spot. ${RETRY_HINT}`;
    case 'nearly_collinear_corners':
      return `The corners you tapped are almost in a straight line, so they do not outline a card. Tap the outer corner of each of the four corner squares. ${RETRY_HINT}`;
    case 'crossed_corners':
      return `The lines between your corners cross each other, which usually means two corners were tapped in the wrong order. Go around the card in one direction: top-left, top-right, bottom-right, bottom-left. ${RETRY_HINT}`;
    case 'out_of_order_corners':
      return `The corners were tapped in the wrong order. Tap them clockwise: top-left, top-right, bottom-right, bottom-left. ${RETRY_HINT}`;
    case 'wrong_start_corner': {
      const which = tappedIndex !== undefined ? ` The corner marked "Start here" is your ${ORDINAL[tappedIndex]} tap.` : '';
      return `You started at the wrong corner. Start at the corner at the left end of the thick printed bar along the top of the card, then go clockwise.${which} ${RETRY_HINT}`;
    }
  }
}

const defaultDeps: CornerFlowDeps = { validate: validateCorners, decode };

/**
 * Validates the four tapped corners and, only when they pass, decodes the card.
 * On rejection, returns a message and the retry actions; `decode` is not called.
 */
export function submitCorners(
  prepared: PreparedImage,
  corners: Quad<OriginalPoint>,
  deps: Partial<CornerFlowDeps> = {},
): CornerSubmission {
  const validate = deps.validate ?? defaultDeps.validate;
  const decodeFn = deps.decode ?? defaultDeps.decode;
  const result = validate(corners, prepared);
  if (result.status === 'rejected') {
    if (result.reason === 'wrong_start_corner') {
      return {
        kind: 'rejected',
        reason: result.reason,
        message: cornerRejectionMessage(result.reason, result.startFrom.tappedIndex),
        startFrom: { ...result.startFrom, label: 'Start here' },
        actions: CORNER_RETRY_ACTIONS,
      };
    }
    return {
      kind: 'rejected',
      reason: result.reason,
      message: cornerRejectionMessage(result.reason),
      actions: CORNER_RETRY_ACTIONS,
    };
  }
  const card = decodeFn(prepared, { corners });
  return result.topIndicator === 'indeterminate'
    ? { kind: 'decoded', card, notice: TOP_INDICATOR_NOTICE }
    : { kind: 'decoded', card };
}
