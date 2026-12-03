// Highlighter: draws diagnostic overlays on a canvas at the ORIGINAL photograph's full resolution.
// Every position is a CARD_LAYOUT region mapped through `mapping.toImage`, so every coordinate drawn
// is an OriginalPoint. State is never conveyed by color alone: each state has its own dash pattern
// and a text label. Line widths and font sizes scale with the canvas size so overlays stay legible
// on large photos.

import type { CardRect, CardToPhotoMapping, OriginalPoint, Quad } from '../types';
import { cardPoint } from '../types';

/** Minimal slice of CanvasRenderingContext2D used here, so tests can pass a recording mock. */
export interface OverlayContext {
  readonly canvas: { readonly width: number; readonly height: number };
  strokeStyle: string | CanvasGradient | CanvasPattern;
  fillStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineJoin: CanvasLineJoin;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  save(): void;
  restore(): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  closePath(): void;
  stroke(): void;
  fill(): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
  setLineDash(segments: number[]): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
}

export type OutlineKind =
  | 'marked'
  | 'blank'
  | 'uncertain'
  | 'collision-source'
  | 'repeat-supplier';

export interface OutlineStyle {
  kind: OutlineKind;
  /** Draw thicker, for a selected row (Requirement 6.7). */
  emphasized?: boolean;
  /** Overrides the default text label for the kind. */
  label?: string;
}

/** Dash pattern in multiples of the line width. Empty array means a solid line. All patterns differ. */
export const DASH_PATTERNS: Readonly<Record<OutlineKind, readonly number[]>> = {
  marked: [],
  uncertain: [6, 3],
  blank: [1, 4],
  'collision-source': [10, 3, 2, 3],
  'repeat-supplier': [3, 3, 9, 3],
};

export const OUTLINE_LABELS: Readonly<Record<OutlineKind, string>> = {
  marked: 'Marked',
  uncertain: 'Uncertain',
  blank: 'Blank',
  'collision-source': 'Collision',
  'repeat-supplier': 'Repeats this',
};

const BASE_DIMENSION = 1000;

/** Overlay scale: 1 at a 1000 px long side, growing with the photograph, never below 1. */
export function overlayScale(ctx: Pick<OverlayContext, 'canvas'>): number {
  return Math.max(1, Math.max(ctx.canvas.width, ctx.canvas.height) / BASE_DIMENSION);
}

/** Pure. The four corners (TL, TR, BR, BL) of a Card_Coordinates region in original pixels. */
export function outlineQuad(mapping: CardToPhotoMapping, region: CardRect): Quad<OriginalPoint> {
  const { x, y, width, height } = region;
  return [
    mapping.toImage(cardPoint(x, y)),
    mapping.toImage(cardPoint(x + width, y)),
    mapping.toImage(cardPoint(x + width, y + height)),
    mapping.toImage(cardPoint(x, y + height)),
  ];
}

function tracePath(ctx: OverlayContext, quad: readonly OriginalPoint[]): void {
  ctx.beginPath();
  quad.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

/** Draws a white backing rectangle and black text with its top-left near (x, y). */
function drawLabel(ctx: OverlayContext, text: string, x: number, y: number, fontPx: number): void {
  ctx.font = `bold ${fontPx}px sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const pad = fontPx * 0.2;
  const w = ctx.measureText(text).width;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - pad, y - pad, w + 2 * pad, fontPx + 2 * pad);
  ctx.fillStyle = '#000000';
  ctx.fillText(text, x, y);
}

export function drawChoiceOutline(
  ctx: OverlayContext,
  mapping: CardToPhotoMapping,
  region: CardRect,
  style: OutlineStyle,
): void {
  const quad = outlineQuad(mapping, region);
  const k = overlayScale(ctx);
  const lineWidth = (style.emphasized ? 4 : 2) * k;
  ctx.save();
  ctx.lineJoin = 'round';
  // White halo first so the black dashes stay visible on dark photo areas.
  ctx.setLineDash([]);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = lineWidth * 2;
  tracePath(ctx, quad);
  ctx.stroke();
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = lineWidth;
  ctx.setLineDash(DASH_PATTERNS[style.kind].map((d) => d * lineWidth));
  tracePath(ctx, quad);
  ctx.stroke();
  ctx.setLineDash([]);
  // Label just above the top-left corner of the region, kept inside the canvas.
  const tl = quad[0];
  const fontPx = 12 * k;
  const x = Math.max(fontPx * 0.2, Math.min(tl.x, ctx.canvas.width - fontPx * 6));
  const y = Math.max(fontPx * 0.2, tl.y - fontPx * 1.5);
  drawLabel(ctx, style.label ?? OUTLINE_LABELS[style.kind], x, y, fontPx);
  ctx.restore();
}

const CORNER_NAMES = ['TL', 'TR', 'BR', 'BL'] as const;

/** Draws a crosshair ring and a text name at each tapped or detected outer marker corner. */
export function drawCorners(ctx: OverlayContext, corners: readonly OriginalPoint[]): void {
  const k = overlayScale(ctx);
  const radius = 8 * k;
  ctx.save();
  ctx.setLineDash([]);
  corners.forEach((p, i) => {
    for (const [color, width] of [['#ffffff', 5 * k], ['#000000', 2 * k]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.moveTo(p.x - radius * 1.8, p.y);
      ctx.lineTo(p.x + radius * 1.8, p.y);
      ctx.moveTo(p.x, p.y - radius * 1.8);
      ctx.lineTo(p.x, p.y + radius * 1.8);
      ctx.stroke();
    }
    drawLabel(ctx, `Corner ${CORNER_NAMES[i] ?? i + 1}`, p.x + radius * 1.2, p.y + radius * 1.2, 12 * k);
  });
  ctx.restore();
}

export interface NumberedCornerOptions {
  /** Original pixels per CSS pixel on screen (1 / displayed scale), so markers keep a fixed on-screen size. */
  unit: number;
  /** Index of the corner being adjusted, drawn with a dashed outer ring and the text "(selected)". */
  selected?: number | null;
}

/**
 * Draws a numbered marker (1 to 4) at each placed corner. Sizes are in on-screen pixels (via `unit`), so a
 * marker stays visible when a large photo is shown small. The number is text; the selected corner also gets
 * a dashed ring and a text suffix, never color alone.
 */
export function drawNumberedCorners(
  ctx: OverlayContext,
  corners: readonly OriginalPoint[],
  options: NumberedCornerOptions,
): void {
  const u = Math.max(options.unit, 0.01);
  const radius = 10 * u;
  const fontPx = 16 * u;
  ctx.save();
  corners.forEach((p, i) => {
    ctx.setLineDash([]);
    for (const [color, width] of [['#ffffff', 5 * u], ['#000000', 2 * u]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.moveTo(p.x - radius * 1.8, p.y);
      ctx.lineTo(p.x + radius * 1.8, p.y);
      ctx.moveTo(p.x, p.y - radius * 1.8);
      ctx.lineTo(p.x, p.y + radius * 1.8);
      ctx.stroke();
    }
    if (options.selected === i) {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2.5 * u;
      ctx.setLineDash([5 * u, 4 * u]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 1.7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const text = options.selected === i ? `${i + 1} (selected)` : `${i + 1}`;
    const labelW = text.length * fontPx * 0.65;
    const x = p.x + radius * 1.4 + labelW > ctx.canvas.width ? p.x - radius * 1.4 - labelW : p.x + radius * 1.4;
    const y = Math.min(p.y + radius * 0.6, ctx.canvas.height - fontPx * 1.4);
    drawLabel(ctx, text, Math.max(fontPx * 0.2, x), y, fontPx);
  });
  ctx.restore();
}

/**
 * Marks the corner the student must tap first (wrong_start_corner retry).
 * `scale` overrides the size multiplier (default: grows with the photo, see `overlayScale`).
 */
export function drawStartHere(ctx: OverlayContext, point: OriginalPoint, scale?: number): void {
  const k = scale ?? overlayScale(ctx);
  const size = 14 * k;
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineJoin = 'round';
  // Arrow-like triangle pointing at the point from the upper left.
  for (const [color, width] of [['#ffffff', 6 * k], ['#000000', 2.5 * k]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(point.x - size * 2, point.y - size);
    ctx.lineTo(point.x - size, point.y - size * 2);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.moveTo(point.x, point.y);
  ctx.lineTo(point.x - size * 2, point.y - size);
  ctx.lineTo(point.x - size, point.y - size * 2);
  ctx.closePath();
  ctx.fill();
  const fontPx = 16 * k;
  const x = Math.max(fontPx * 0.2, point.x - size * 2 - fontPx * 4);
  drawLabel(ctx, 'Start here', x, Math.max(fontPx * 0.2, point.y - size * 2 - fontPx * 1.6), fontPx);
  ctx.restore();
}
