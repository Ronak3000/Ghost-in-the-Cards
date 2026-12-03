// Pure state for choosing the four card corners (task 10.12). No DOM access.
// Two separate points: the saved corners, and a placement cursor that moves freely to the next corner.
// Arrow keys move the cursor in "place" mode. Saved corners only move in "adjust" mode, on the one
// corner the user selected, so placing corner 2 can never drag corner 1.

import type { OriginalPoint, OriginalSize } from '../types';
import { originalPoint } from '../types';
import { nudgePoint, photoNudgeStep } from './nudge';

export const CORNER_COUNT = 4;
export const CORNER_LABELS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'] as const;

// Where the cursor starts for each corner, as a fraction of the photo: the expected region of that corner
// when the card fills the middle of the frame.
const START_FRACTIONS = [
  [0.25, 0.25],
  [0.75, 0.25],
  [0.75, 0.75],
  [0.25, 0.75],
] as const;

export function startCursor(index: number, size: OriginalSize): OriginalPoint {
  const f = START_FRACTIONS[Math.min(Math.max(index, 0), CORNER_COUNT - 1)]!;
  return originalPoint(size.width * f[0], size.height * f[1]);
}

export type SelectionMode = 'place' | 'adjust';

export interface CornerSelection {
  /** Saved corners in order TL, TR, BR, BL (0 to 4 of them). */
  readonly corners: readonly OriginalPoint[];
  /** Placement cursor. Never changes a saved corner. */
  readonly cursor: OriginalPoint;
  readonly mode: SelectionMode;
  /** Index of the saved corner being adjusted, or null outside adjust mode. */
  readonly selected: number | null;
}

export type CornerAction =
  | { type: 'tap'; point: OriginalPoint }
  | { type: 'place' }
  | { type: 'move'; key: string; shift: boolean }
  | { type: 'undo' }
  | { type: 'startOver' }
  | { type: 'adjust'; index: number }
  | { type: 'done' };

export function initialSelection(size: OriginalSize): CornerSelection {
  return { corners: [], cursor: startCursor(0, size), mode: 'place', selected: null };
}

function place(state: CornerSelection, point: OriginalPoint, size: OriginalSize): CornerSelection {
  const n = state.corners.length;
  if (n >= CORNER_COUNT) return state;
  const corners = [...state.corners, point];
  return { ...state, corners, cursor: corners.length < CORNER_COUNT ? startCursor(corners.length, size) : point };
}

function replaceSelected(state: CornerSelection, point: OriginalPoint): CornerSelection {
  if (state.selected === null) return state;
  return { ...state, corners: state.corners.map((c, i) => (i === state.selected ? point : c)) };
}

export function cornerSelectionReducer(state: CornerSelection, action: CornerAction, size: OriginalSize): CornerSelection {
  switch (action.type) {
    case 'tap':
      return state.mode === 'adjust' ? replaceSelected(state, action.point) : place(state, action.point, size);
    case 'place':
      return state.mode === 'adjust' ? cornerSelectionReducer(state, { type: 'done' }, size) : place(state, state.cursor, size);
    case 'move': {
      const step = photoNudgeStep(size, action.shift);
      if (state.mode === 'adjust' && state.selected !== null) {
        const moved = nudgePoint(state.corners[state.selected]!, action.key, step, size);
        return moved ? replaceSelected(state, moved) : state;
      }
      const moved = nudgePoint(state.cursor, action.key, step, size);
      return moved ? { ...state, cursor: moved } : state;
    }
    case 'undo': {
      const last = state.corners[state.corners.length - 1];
      if (last === undefined) return state;
      // The cursor goes back to the removed point so the replacement starts nearby.
      return { corners: state.corners.slice(0, -1), cursor: last, mode: 'place', selected: null };
    }
    case 'startOver':
      return initialSelection(size);
    case 'adjust':
      return action.index >= 0 && action.index < state.corners.length
        ? { ...state, mode: 'adjust', selected: action.index }
        : state;
    case 'done':
      return { ...state, mode: 'place', selected: null };
  }
}

/** One short instruction for the current state, e.g. "1 of 4 · Tap the top-left marker." */
export function instructionText(state: CornerSelection): string {
  if (state.mode === 'adjust' && state.selected !== null) {
    return `Adjusting corner ${state.selected + 1} of 4 · Move it with the arrow keys or tap a new spot, then press Done.`;
  }
  const n = state.corners.length;
  if (n >= CORNER_COUNT) return 'All 4 corners placed · Read the card, or adjust a corner first.';
  return `${n + 1} of 4 · Tap the ${CORNER_LABELS[n]} marker.`;
}
