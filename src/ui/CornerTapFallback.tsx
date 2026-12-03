// Corner_Tap_Fallback: the student marks the four outer Corner_Marker corners in order TL, TR, BR, BL.
// Each tap is recorded unmodified as an OriginalPoint. This component does not validate or decode;
// it hands the four corners to `onComplete` when the student presses "Read card".
//
// Two separate points (see cornerSelection.ts):
//   - the placement cursor: arrow keys move it, Enter places the next corner there. It starts near the
//     expected region of each next corner and never moves a saved corner.
//   - a saved corner chosen for adjustment ("Adjust" mode, shown in text): arrow keys or a tap move only that
//     corner until the student presses Done.
// Keyboard steps scale with the photo size (see photoNudgeStep). Pointer/touch: a ~4x loupe with a crosshair
// shows while the pointer is down; the tap commits on pointerup.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { drawNumberedCorners, drawStartHere } from '../decode/highlighter';
import type { OriginalPoint, OriginalSize, Quad } from '../types';
import { originalSize } from '../types';
import type { CornerStartFrom } from './cornerFlow';
import {
  CORNER_COUNT,
  CORNER_LABELS,
  cornerSelectionReducer,
  initialSelection,
  instructionText,
  type CornerAction,
  type CornerSelection,
} from './cornerSelection';
import { LOUPE_SIZE, loupePosition, loupeSource, photoNudgeStep } from './nudge';
import { displayedBox, pointerToOriginal } from './pointerToOriginal';

export { CORNER_LABELS };

export interface CornerTapFallbackProps {
  /** The loaded original bitmap (never modified) and its size in original pixels. */
  image: { readonly original: CanvasImageSource; readonly width: number; readonly height: number };
  /** Called with the four corners (TL, TR, BR, BL) when the student presses "Read card". */
  onComplete: (corners: Quad<OriginalPoint>) => void;
  /** Plain-language problem from the last "Read card" attempt. Shown with the retry options; the photo stays. */
  problem?: string;
  /** Wrong-start result: draw "Start here" on the photo at this point. */
  startFrom?: Pick<CornerStartFrom, 'point'>;
  /** Called when the student retries: a corner was placed, moved, undone, or cleared, or Adjust mode was entered. */
  onCornersChanged?: () => void;
}

const MARGIN_HINT = 'Tap on the photo';
const COMPLETE_HINT = 'All four corners are placed. Choose Adjust to move one, or press Read card.';

export function CornerTapFallback({ image, onComplete, problem, startFrom, onCornersChanged }: CornerTapFallbackProps) {
  const size: OriginalSize = originalSize(image.width, image.height);
  const [sel, setSel] = useState<CornerSelection>(() => initialSelection(size));
  const selRef = useRef(sel);
  const [hint, setHint] = useState('');
  const [scale, setScale] = useState(0.3); // displayed CSS px per original px
  const containerRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const problemRef = useRef<HTMLDivElement>(null);

  const { corners, cursor, mode, selected } = sel;
  const complete = corners.length === CORNER_COUNT;
  const adjIndex = mode === 'adjust' ? selected : null; // index of the corner being adjusted
  const adjusting = adjIndex !== null;
  const showCursor = !adjusting && !complete;

  function act(action: CornerAction): void {
    const prev = selRef.current;
    const next = cornerSelectionReducer(prev, action, size);
    if (next === prev) return;
    selRef.current = next;
    setSel(next);
    if (next.corners !== prev.corners || action.type === 'adjust') onCornersChanged?.();
  }

  // Track the displayed scale so markers keep a fixed on-screen size on any photo.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = (): void => {
      const box = displayedBox(el.getBoundingClientRect(), size);
      if (box) setScale(box.scale);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [size.width, size.height]); // eslint-disable-line react-hooks/exhaustive-deps

  // Photo layer: drawn once per image, at original resolution.
  useEffect(() => {
    const canvas = photoRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.drawImage(image.original, 0, 0);
  }, [image]);

  // Overlay layer: numbered corners and the wrong-start marker, at original resolution.
  useEffect(() => {
    const canvas = overlayRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const unit = 1 / scale;
    drawNumberedCorners(ctx, corners, { unit, selected: adjIndex });
    if (startFrom) drawStartHere(ctx, startFrom.point, unit);
  }, [corners, adjIndex, startFrom, scale]);

  // Bring a new problem message into view and announce it.
  useEffect(() => {
    if (problem) problemRef.current?.focus();
  }, [problem]);

  // Loupe: shown while a pointer is down over the photo. Display only; the committed point is the pointerup point.
  const [loupe, setLoupe] = useState<{ point: OriginalPoint; left: number; top: number; scale: number } | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement>(null);
  const activePointer = useRef<number | null>(null);

  useEffect(() => {
    const canvas = loupeCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !loupe) return;
    const src = loupeSource(loupe.point, loupe.scale);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    // Clip the source rectangle to the bitmap so out-of-range areas stay black.
    const sx0 = Math.max(0, src.x);
    const sy0 = Math.max(0, src.y);
    const sx1 = Math.min(size.width, src.x + src.size);
    const sy1 = Math.min(size.height, src.y + src.size);
    if (sx1 > sx0 && sy1 > sy0) {
      const k = canvas.width / src.size;
      ctx.drawImage(image.original, sx0, sy0, sx1 - sx0, sy1 - sy0, (sx0 - src.x) * k, (sy0 - src.y) * k, (sx1 - sx0) * k, (sy1 - sy0) * k);
    }
    // Crosshair at the exact point: white halo under a black line, so it shows on any background.
    const mid = canvas.width / 2;
    for (const [w, c] of [[3, '#fff'], [1, '#000']] as const) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(mid, 0);
      ctx.lineTo(mid, canvas.height);
      ctx.moveTo(0, mid);
      ctx.lineTo(canvas.width, mid);
      ctx.stroke();
    }
  }, [loupe, image, size.width, size.height]);

  function updateLoupe(e: PointerEvent<HTMLDivElement>): OriginalPoint | null {
    const el = containerRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const p = pointerToOriginal({ x: e.clientX, y: e.clientY }, r, size);
    const box = displayedBox(r, size);
    if (p === null || box === null) {
      setLoupe(null);
      return null;
    }
    const pos = loupePosition({ x: e.clientX - r.left, y: e.clientY - r.top }, r);
    setLoupe({ point: p, left: pos.left, top: pos.top, scale: box.scale });
    return p;
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>): void {
    if (activePointer.current !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (complete && !adjusting) return;
    activePointer.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updateLoupe(e);
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>): void {
    if (activePointer.current === e.pointerId) updateLoupe(e);
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>): void {
    if (activePointer.current !== e.pointerId) return;
    activePointer.current = null;
    setLoupe(null);
    const el = containerRef.current;
    if (!el) return;
    const p = pointerToOriginal({ x: e.clientX, y: e.clientY }, el.getBoundingClientRect(), size);
    if (p === null) {
      setHint(MARGIN_HINT);
      return;
    }
    setHint('');
    act({ type: 'tap', point: p });
  }

  function onPointerCancel(e: PointerEvent<HTMLDivElement>): void {
    if (activePointer.current !== e.pointerId) return;
    activePointer.current = null;
    setLoupe(null);
  }

  function onPointerUpComplete(e: PointerEvent<HTMLDivElement>): void {
    // A tap after all four corners are placed (and not adjusting) explains what to do next.
    if (complete && !adjusting) setHint(COMPLETE_HINT);
    onPointerUp(e);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>): void {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!adjusting && complete) setHint(COMPLETE_HINT);
      else {
        setHint('');
        act({ type: 'place' });
      }
      return;
    }
    if (e.key === 'Escape' && adjusting) {
      e.preventDefault();
      act({ type: 'done' });
      return;
    }
    if (/^[1-4]$/.test(e.key)) {
      const index = Number(e.key) - 1;
      if (index < corners.length) {
        e.preventDefault();
        setHint('');
        act({ type: 'adjust', index });
      }
      return;
    }
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    if (!adjusting && complete) {
      setHint(COMPLETE_HINT);
      return;
    }
    act({ type: 'move', key: e.key, shift: e.shiftKey });
  }

  const next = corners.length;
  const unit = 1 / scale;
  const arm = 22 * unit;
  const step = photoNudgeStep(size, false);
  const stepShift = photoNudgeStep(size, true);
  const activePoint = adjIndex !== null ? corners[adjIndex]! : cursor;
  const modeText = adjIndex !== null
    ? `Mode: adjusting corner ${adjIndex + 1}`
    : complete
      ? 'Mode: all corners placed'
      : `Mode: placing corner ${next + 1}`;

  return (
    <section className="gic-corners" aria-label="Mark the card corners">
      {problem !== undefined && (
        <div ref={problemRef} className="gic-corners__problem gic-problem" role="alert" tabIndex={-1}>
          {problem}
        </div>
      )}
      <div className="gic-corners__instr">
        <p className="gic-instruction" role="status" aria-live="polite">
          {instructionText(sel)}
        </p>
        <p className="gic-corners__hint" aria-live="polite">
          {hint || (complete || adjusting ? '' : 'For manual alignment, tap the outside tip of the solid black square beyond the answer grid.')}
        </p>
      </div>
      <div className="gic-corners__photo">
        <div
          ref={containerRef}
          className="gic-photo"
          role="application"
          tabIndex={0}
          aria-label={`Photo. ${modeText}. ${
            adjusting ? 'Arrow keys move the selected corner.' : 'Arrow keys move the cursor, not the saved corners.'
          } Enter ${adjusting ? 'finishes adjusting' : complete ? 'does nothing more' : `places corner ${next + 1}`}. ${
            adjusting ? 'Corner' : 'Cursor'
          } at ${Math.round(activePoint.x)}, ${Math.round(activePoint.y)}.`}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUpComplete}
          onPointerCancel={onPointerCancel}
          onLostPointerCapture={onPointerCancel}
          // Sizing variables only; all other styling is in app.css.
          style={{ ['--gic-photo-ratio' as string]: `${image.width} / ${image.height}`, ['--gic-photo-aspect' as string]: image.width / image.height }}
        >
          <canvas ref={photoRef} className="gic-photo__layer" width={image.width} height={image.height} aria-hidden="true" />
          <canvas ref={overlayRef} className="gic-photo__layer" width={image.width} height={image.height} aria-hidden="true" />
          {showCursor && (
            // Placement cursor: dashed crosshair with a text label. The SVG viewBox is the photo in original
            // pixels and its default preserveAspectRatio matches object-fit: contain, so it lines up with the canvases.
            <svg
              className="gic-photo__layer gic-photo__cursor"
              viewBox={`0 0 ${image.width} ${image.height}`}
              aria-hidden="true"
              data-testid="placement-cursor"
            >
              {[
                ['#fff', 5, undefined],
                ['#000', 2, '6 4'],
              ].map(([stroke, w, dash]) => (
                <path
                  key={String(stroke)}
                  d={`M${cursor.x - arm} ${cursor.y}H${cursor.x + arm}M${cursor.x} ${cursor.y - arm}V${cursor.y + arm}`}
                  stroke={String(stroke)}
                  strokeWidth={Number(w)}
                  strokeDasharray={dash ? String(dash) : undefined}
                  vectorEffect="non-scaling-stroke"
                  fill="none"
                />
              ))}
              <text
                x={Math.min(cursor.x + arm * 0.5, image.width - 90 * unit)}
                y={Math.max(cursor.y - arm * 0.5, 16 * unit)}
                fontSize={14 * unit}
                fontWeight="bold"
                fontFamily="sans-serif"
                fill="#000"
                stroke="#fff"
                strokeWidth={4 * unit}
                paintOrder="stroke"
              >
                {`Next: ${next + 1}`}
              </text>
            </svg>
          )}
          {loupe && (
            <canvas
              ref={loupeCanvasRef}
              className="gic-loupe"
              width={LOUPE_SIZE}
              height={LOUPE_SIZE}
              aria-hidden="true"
              data-testid="loupe"
              style={{ left: loupe.left, top: loupe.top }}
            />
          )}
        </div>
      </div>
      <div className="gic-corners__actions">
        <button type="button" className="gic-primary" disabled={!complete} onClick={() => complete && onComplete(corners as unknown as Quad<OriginalPoint>)}>
          Read card
        </button>
        <button type="button" onClick={() => act({ type: 'undo' })} disabled={corners.length === 0}>
          Undo last corner
        </button>
        <button
          type="button"
          onClick={() => {
            setHint('');
            act({ type: 'startOver' });
          }}
          disabled={corners.length === 0}
        >
          Start over
        </button>
      </div>
      <div className="gic-corners__adjust">
        <p className="gic-corners__mode">{modeText}</p>
        {corners.length > 0 && (
          <div role="group" aria-label="Adjust a saved corner" className="gic-corners__adjust-buttons">
            <span className="gic-corners__adjust-label">Adjust:</span>
            {corners.map((_, i) => (
              <button key={i} type="button" aria-pressed={adjIndex === i} onClick={() => act({ type: 'adjust', index: i })}>
                {`Corner ${i + 1}`}
              </button>
            ))}
            {adjusting && (
              <button type="button" onClick={() => act({ type: 'done' })}>
                Done
              </button>
            )}
          </div>
        )}
        <details className="gic-corners__help">
          <summary>Keyboard help</summary>
          <p>
            Tab to the photo. Arrow keys move the dashed cross by {step} photo pixel{step === 1 ? '' : 's'} ({stepShift} with Shift). Enter
            places the corner at the cross. Saved corners stay where they are. To fix one, press its number key (1 to 4) or choose
            Adjust, move it with the arrows, then press Enter, Escape, or Done.
          </p>
        </details>
      </div>
    </section>
  );
}
