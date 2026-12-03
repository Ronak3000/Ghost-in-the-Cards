// Pure helpers for keyboard nudging and loupe geometry (task 10.3). No DOM access.

import type { OriginalPoint, OriginalSize } from '../types';
import { originalPoint } from '../types';

export const NUDGE_STEP = 1;
export const NUDGE_STEP_SHIFT = 10;

export function nudgeStep(shift: boolean): number {
  return shift ? NUDGE_STEP_SHIFT : NUDGE_STEP;
}

/**
 * Keyboard step in original pixels, relative to the photo size so placing a corner on a large photo is practical.
 * Plain arrow: floor(longest side / 1000) px, at least 1 (1200 px photo: 1 px; 4000 px photo: 4 px).
 * Shift: 10 times that (4000 px photo: 40 px).
 */
export function photoNudgeStep(size: OriginalSize, shift: boolean): number {
  const base = Math.max(1, Math.floor(Math.max(size.width, size.height) / 1000));
  return shift ? base * NUDGE_STEP_SHIFT : base;
}

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * Moves `p` by `step` original pixels along the arrow key's direction and clamps to [0, width] x [0, height].
 * No snapping or rounding. Returns null for a key that is not an arrow key.
 */
export function nudgePoint(p: OriginalPoint, key: string, step: number, size: OriginalSize): OriginalPoint | null {
  const dir = ARROWS[key];
  if (!dir) return null;
  return originalPoint(
    Math.min(size.width, Math.max(0, p.x + dir[0] * step)),
    Math.min(size.height, Math.max(0, p.y + dir[1] * step)),
  );
}

export const LOUPE_SIZE = 120; // CSS px, square
export const LOUPE_ZOOM = 4; // magnification relative to the displayed photo scale
const LOUPE_GAP = 24; // CSS px between the pointer and the loupe edge

/** Source rectangle in original pixels shown by the loupe, centred on `p`. Unclamped (the canvas clips). */
export function loupeSource(p: OriginalPoint, displayScale: number): { x: number; y: number; size: number } {
  const size = LOUPE_SIZE / (LOUPE_ZOOM * displayScale);
  return { x: p.x - size / 2, y: p.y - size / 2, size };
}

/**
 * Container-relative top-left of the loupe so a finger does not cover it: above the pointer when there is
 * room, otherwise beside it (to the right, or the left near the right edge). Kept inside the container.
 */
export function loupePosition(
  pointer: { x: number; y: number },
  container: { width: number; height: number },
): { left: number; top: number } {
  const clamp = (v: number, max: number) => Math.max(0, Math.min(v, Math.max(0, max)));
  const maxLeft = container.width - LOUPE_SIZE;
  const maxTop = container.height - LOUPE_SIZE;
  if (pointer.y - LOUPE_GAP - LOUPE_SIZE >= 0) {
    return { left: clamp(pointer.x - LOUPE_SIZE / 2, maxLeft), top: pointer.y - LOUPE_GAP - LOUPE_SIZE };
  }
  const right = pointer.x + LOUPE_GAP + LOUPE_SIZE <= container.width;
  const left = right ? pointer.x + LOUPE_GAP : pointer.x - LOUPE_GAP - LOUPE_SIZE;
  return { left: clamp(left, maxLeft), top: clamp(pointer.y - LOUPE_SIZE / 2, maxTop) };
}
