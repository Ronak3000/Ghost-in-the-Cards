// @vitest-environment jsdom
// Task 10.14 regression tests for the keyboard corner flow (Requirements 4.2, 4.3, 4.6, 4.7, 4.15, 4.16).
// Renders the real component. Only the canvas is stubbed (installCanvasStub); no production behavior is changed.
// jsdom has no layout, so these tests drive the photo with the keyboard, which is the path the bug was in.

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { activePoint, contextOf, installCanvasStub } from '../testing/appHarness';
import type { OriginalPoint } from '../types';
import { CornerTapFallback } from './CornerTapFallback';

const SIZE = 1200;
const image = { original: {} as unknown as CanvasImageSource, width: SIZE, height: SIZE };

beforeAll(installCanvasStub);
afterEach(cleanup);

function setup(extra: Partial<Parameters<typeof CornerTapFallback>[0]> = {}) {
  const onComplete = vi.fn<(c: readonly OriginalPoint[]) => void>();
  const onCornersChanged = vi.fn();
  const utils = render(
    <CornerTapFallback image={image} onComplete={onComplete as never} onCornersChanged={onCornersChanged} {...extra} />,
  );
  const photo = screen.getByRole('application');
  const press = (key: string, shiftKey = false): void => {
    fireEvent.keyDown(photo, { key, shiftKey });
  };
  /** Moves the placement cursor (or the adjusted corner) to `target` with arrow keys: 10 px with Shift, else 1 px. */
  const moveTo = (target: { x: number; y: number }): void => {
    for (let guard = 0; guard < 400; guard++) {
      const p = activePoint(photo);
      const dx = target.x - p.x;
      const dy = target.y - p.y;
      if (dx === 0 && dy === 0) return;
      if (dx !== 0) press(dx > 0 ? 'ArrowRight' : 'ArrowLeft', Math.abs(dx) >= 10);
      else press(dy > 0 ? 'ArrowDown' : 'ArrowUp', Math.abs(dy) >= 10);
    }
    throw new Error('moveTo did not converge');
  };
  const placeAt = (target: { x: number; y: number }): void => {
    moveTo(target);
    press('Enter');
  };
  /** Reads a saved corner by selecting it with its number key, then leaving adjust mode. */
  const savedCorner = (n: number): { x: number; y: number } => {
    press(String(n));
    const p = activePoint(photo);
    expect(p.kind).toBe('Corner');
    press('Escape');
    return { x: p.x, y: p.y };
  };
  const overlayTexts = (): string[] => {
    const canvases = utils.container.querySelectorAll<HTMLCanvasElement>('.gic-photo canvas');
    return contextOf(canvases[1]!).texts;
  };
  return { ...utils, photo, press, moveTo, placeAt, savedCorner, overlayTexts, onComplete, onCornersChanged };
}

// A card photographed a little rotated: distinct, valid corner positions inside the 1200 px frame.
const CORNERS = [
  { x: 220, y: 118 },
  { x: 1116, y: 226 },
  { x: 994, y: 1105 },
  { x: 128, y: 994 },
];

describe('CornerTapFallback: keyboard placement', () => {
  it('places four distinct corners with the keyboard and passes them to onComplete', () => {
    const t = setup();
    expect((screen.getByRole('button', { name: 'Read card' }) as HTMLButtonElement).disabled).toBe(true);
    CORNERS.forEach((c, i) => {
      expect(screen.getByRole('status').textContent).toContain(`${i + 1} of 4`);
      t.placeAt(c);
    });
    expect(screen.getByRole('status').textContent).toContain('All 4 corners placed');
    const read = screen.getByRole('button', { name: 'Read card' });
    expect((read as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(read);
    expect(t.onComplete).toHaveBeenCalledTimes(1);
    const got = t.onComplete.mock.calls[0]![0];
    expect(got.map((p) => ({ x: p.x, y: p.y }))).toEqual(CORNERS);
    expect(new Set(got.map((p) => `${p.x},${p.y}`)).size).toBe(4);
  });

  it('starts the cursor for each next corner near its expected region, not on the previous corner', () => {
    const t = setup();
    expect(activePoint(t.photo)).toMatchObject({ kind: 'Cursor', x: 300, y: 300 });
    t.placeAt({ x: 220, y: 118 });
    expect(activePoint(t.photo)).toMatchObject({ kind: 'Cursor', x: 900, y: 300 });
  });

  it('moving the separate cursor never moves a saved corner', () => {
    const t = setup();
    t.placeAt(CORNERS[0]!);
    // Move the cursor a long way toward corner 2, in both directions.
    for (let i = 0; i < 15; i++) t.press('ArrowRight', true);
    for (let i = 0; i < 5; i++) t.press('ArrowDown', true);
    t.press('ArrowLeft');
    expect(t.savedCorner(1)).toEqual(CORNERS[0]);
    t.placeAt(CORNERS[1]!);
    for (let i = 0; i < 7; i++) t.press('ArrowUp', true);
    expect(t.savedCorner(1)).toEqual(CORNERS[0]);
    expect(t.savedCorner(2)).toEqual(CORNERS[1]);
  });

  it('Enter at the cursor does not place two corners on the same spot after moving', () => {
    const t = setup();
    t.press('Enter'); // corner 1 at the start cursor
    t.press('Enter'); // corner 2 at ITS start cursor, not on top of corner 1
    expect(t.savedCorner(1)).not.toEqual(t.savedCorner(2));
  });
});

describe('CornerTapFallback: explicit adjust', () => {
  it('moves only the chosen saved corner, by key and by the Adjust buttons', () => {
    const t = setup();
    for (const c of CORNERS.slice(0, 3)) t.placeAt(c);
    t.press('2');
    expect(screen.getByText('Mode: adjusting corner 2')).toBeTruthy();
    t.press('ArrowRight');
    t.press('ArrowDown', true);
    t.press('Escape');
    expect(t.savedCorner(1)).toEqual(CORNERS[0]);
    expect(t.savedCorner(2)).toEqual({ x: CORNERS[1]!.x + 1, y: CORNERS[1]!.y + 10 });
    expect(t.savedCorner(3)).toEqual(CORNERS[2]);

    // The on-screen Adjust control does the same for corner 3, then Done returns to placing.
    const group = screen.getByRole('group', { name: 'Adjust a saved corner' });
    fireEvent.click(within(group).getByRole('button', { name: 'Corner 3' }));
    expect(screen.getByText('Mode: adjusting corner 3')).toBeTruthy();
    t.press('ArrowLeft', true);
    fireEvent.click(within(group).getByRole('button', { name: 'Done' }));
    expect(screen.getByText('Mode: placing corner 4')).toBeTruthy();
    expect(t.savedCorner(3)).toEqual({ x: CORNERS[2]!.x - 10, y: CORNERS[2]!.y });
    expect(t.savedCorner(1)).toEqual(CORNERS[0]);
  });

  it('undoes one corner, replaces it, and reads the card with the replacement', () => {
    const t = setup();
    for (const c of CORNERS) t.placeAt(c);
    fireEvent.click(screen.getByRole('button', { name: 'Undo last corner' }));
    expect(screen.getByRole('status').textContent).toContain('4 of 4');
    expect((screen.getByRole('button', { name: 'Read card' }) as HTMLButtonElement).disabled).toBe(true);
    // The cursor starts on the removed point, so a small move replaces it.
    expect(activePoint(t.photo)).toMatchObject({ kind: 'Cursor', x: CORNERS[3]!.x, y: CORNERS[3]!.y });
    const replacement = { x: CORNERS[3]!.x + 3, y: CORNERS[3]!.y - 2 };
    t.placeAt(replacement);
    fireEvent.click(screen.getByRole('button', { name: 'Read card' }));
    const got = t.onComplete.mock.calls[0]![0].map((p) => ({ x: p.x, y: p.y }));
    expect(got).toEqual([...CORNERS.slice(0, 3), replacement]);
  });
});

describe('CornerTapFallback: wrong-start marker and error', () => {
  const startFrom = { point: { x: 220, y: 118 } as OriginalPoint };

  it('draws "Start here" when given startFrom, and shows the problem as an alert', () => {
    const t = setup({ startFrom, problem: 'You started at the wrong corner.' });
    expect(screen.getByRole('alert').textContent).toContain('wrong corner');
    expect(t.overlayTexts()).toContain('Start here');
  });

  it('keeps the photo canvases mounted while a problem is shown', () => {
    const t = setup({ problem: 'Two of the corners are in almost the same place.' });
    expect(t.container.querySelectorAll('.gic-photo canvas')).toHaveLength(2);
    expect(screen.getByRole('application')).toBeTruthy();
  });

  it('reports a change (so the owner can clear the error) on undo, start over, a new corner, and adjust', () => {
    const t = setup();
    for (const c of CORNERS) t.placeAt(c);
    t.onCornersChanged.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Undo last corner' }));
    expect(t.onCornersChanged).toHaveBeenCalledTimes(1);
    t.placeAt(CORNERS[3]!);
    expect(t.onCornersChanged).toHaveBeenCalledTimes(2);
    t.press('1'); // enter adjust
    expect(t.onCornersChanged).toHaveBeenCalledTimes(3);
    t.press('ArrowRight'); // nudge in adjust
    expect(t.onCornersChanged).toHaveBeenCalledTimes(4);
    t.press('Escape'); // leaving adjust changes nothing
    expect(t.onCornersChanged).toHaveBeenCalledTimes(4);
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(t.onCornersChanged).toHaveBeenCalledTimes(5);
  });

  it('is operable by keyboard: Undo can be activated with Enter', async () => {
    const t = setup();
    t.placeAt(CORNERS[0]!);
    const user = userEvent.setup();
    const undo = screen.getByRole('button', { name: 'Undo last corner' });
    undo.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('status').textContent).toContain('1 of 4');
  });
});
