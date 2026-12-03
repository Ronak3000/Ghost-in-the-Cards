import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { pbtParams } from '../testing/pbt';
import { originalPoint, originalSize } from '../types';
import {
  cornerSelectionReducer,
  initialSelection,
  instructionText,
  startCursor,
  type CornerAction,
  type CornerSelection,
} from './cornerSelection';

const size = originalSize(4000, 3000);
const run = (s: CornerSelection, ...actions: CornerAction[]) => actions.reduce((acc, a) => cornerSelectionReducer(acc, a, size), s);
const arrow = (key: string, shift = false): CornerAction => ({ type: 'move', key, shift });

describe('cornerSelectionReducer', () => {
  it('places at the cursor and moves the cursor to the next expected corner', () => {
    const s = run(initialSelection(size), arrow('ArrowRight'), { type: 'place' });
    expect(s.corners).toEqual([originalPoint(1000 + 4, 750)]);
    expect(s.cursor).toEqual(startCursor(1, size));
  });

  it('keeps a saved corner fixed while the cursor moves', () => {
    const s = run(initialSelection(size), { type: 'place' }, arrow('ArrowRight', true), arrow('ArrowDown'));
    expect(s.corners).toEqual([startCursor(0, size)]);
    expect(s.cursor).toEqual(originalPoint(3000 + 40, 750 + 4));
  });

  it('adjust mode nudges only the selected corner, and Done returns to placing', () => {
    let s = run(initialSelection(size), { type: 'place' }, { type: 'place' });
    const cursorBefore = s.cursor;
    s = run(s, { type: 'adjust', index: 0 }, arrow('ArrowLeft'));
    expect(s.mode).toBe('adjust');
    expect(s.corners[0]).toEqual(originalPoint(1000 - 4, 750));
    expect(s.corners[1]).toEqual(startCursor(1, size));
    expect(s.cursor).toEqual(cursorBefore);
    s = run(s, { type: 'done' });
    expect(s.mode).toBe('place');
    expect(s.selected).toBeNull();
  });

  it('a tap in adjust mode repositions the selected corner instead of adding one', () => {
    const p = originalPoint(10, 20);
    const s = run(initialSelection(size), { type: 'place' }, { type: 'adjust', index: 0 }, { type: 'tap', point: p });
    expect(s.corners).toEqual([p]);
  });

  it('ignores adjusting a corner that is not saved yet', () => {
    const s = initialSelection(size);
    expect(run(s, { type: 'adjust', index: 2 })).toBe(s);
  });

  it('undo removes the last corner and puts the cursor on it; start over clears', () => {
    let s = run(initialSelection(size), { type: 'place' }, { type: 'place' });
    const second = s.corners[1]!;
    s = run(s, { type: 'undo' });
    expect(s.corners).toHaveLength(1);
    expect(s.cursor).toEqual(second);
    expect(run(s, { type: 'startOver' })).toEqual(initialSelection(size));
  });

  it('does not place a fifth corner', () => {
    const s = run(initialSelection(size), ...Array<CornerAction>(5).fill({ type: 'place' }));
    expect(s.corners).toHaveLength(4);
  });

  it('reads out one short instruction per state', () => {
    expect(instructionText(initialSelection(size))).toBe('1 of 4 · Tap the top-left marker.');
    const full = run(initialSelection(size), ...Array<CornerAction>(4).fill({ type: 'place' }));
    expect(instructionText(full)).toMatch(/^All 4 corners placed/);
    expect(instructionText(run(full, { type: 'adjust', index: 1 }))).toMatch(/^Adjusting corner 2 of 4/);
  });
});

describe('cornerSelectionReducer properties', () => {
  // **Validates: Requirements 4.4, 4.7**
  it('moving the placement cursor never changes saved corners and keeps the cursor on the photo', () => {
    const keys = fc.constantFrom('ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown');
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 3 }), fc.array(fc.tuple(keys, fc.boolean()), { maxLength: 60 }), (placed, moves) => {
        const start = run(initialSelection(size), ...Array<CornerAction>(placed).fill({ type: 'place' }));
        const end = run(start, ...moves.map(([key, shift]) => arrow(key, shift)));
        expect(end.corners).toEqual(start.corners);
        expect(end.cursor.x).toBeGreaterThanOrEqual(0);
        expect(end.cursor.x).toBeLessThanOrEqual(size.width);
        expect(end.cursor.y).toBeGreaterThanOrEqual(0);
        expect(end.cursor.y).toBeLessThanOrEqual(size.height);
      }),
      pbtParams(),
    );
  });
});
