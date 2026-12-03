// The single pointer-to-photo conversion. Used by corner taps (task 10.2) and the loupe (task 10.3), and
// nowhere else. Three stages:
//   1. client px -> container-relative px (container bounding rect)
//   2. container-relative px -> displayed image box (object-fit: contain: letterbox / pillarbox offsets)
//   3. box px -> original photo px (divide by scale)

import type { OriginalPoint, OriginalSize } from '../types';
import { originalPoint } from '../types';

export type FitMode = 'contain';

export interface ContainerRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface ClientPoint {
  readonly x: number;
  readonly y: number;
}

/** Displayed image box inside its container, in container-relative CSS px, plus the CSS-px-per-original-px scale. */
export function displayedBox(
  container: Pick<ContainerRect, 'width' | 'height'>,
  original: OriginalSize,
  fit: FitMode = 'contain',
): { scale: number; offsetX: number; offsetY: number; width: number; height: number } | null {
  if (fit !== 'contain') return null;
  if (!(container.width > 0 && container.height > 0 && original.width > 0 && original.height > 0)) return null;
  const scale = Math.min(container.width / original.width, container.height / original.height);
  const width = original.width * scale;
  const height = original.height * scale;
  return { scale, offsetX: (container.width - width) / 2, offsetY: (container.height - height) / 2, width, height };
}

/**
 * Returns the original-pixel point under the pointer, or null when the pointer is in a letterbox or
 * pillarbox margin (or the geometry is degenerate). A point exactly on the box edge is accepted and
 * clamped to [0, width] x [0, height]. The result is not snapped or rounded.
 */
export function pointerToOriginal(
  client: ClientPoint,
  container: ContainerRect,
  original: OriginalSize,
  fit: FitMode = 'contain',
): OriginalPoint | null {
  const box = displayedBox(container, original, fit);
  if (box === null) return null;
  // Stage 1
  const cx = client.x - container.left;
  const cy = client.y - container.top;
  // Stage 2
  const bx = cx - box.offsetX;
  const by = cy - box.offsetY;
  if (!(bx >= 0 && by >= 0 && bx <= box.width && by <= box.height)) return null;
  // Stage 3, clamped against rounding at the edges
  const x = Math.min(original.width, Math.max(0, bx / box.scale));
  const y = Math.min(original.height, Math.max(0, by / box.scale));
  return originalPoint(x, y);
}
