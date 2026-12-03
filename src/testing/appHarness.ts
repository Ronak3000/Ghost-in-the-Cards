// Test-only helpers for jsdom component tests (task 10.14). Nothing here is used by production code.
//
// jsdom has no canvas and no image decoder, so two things are stubbed:
//   - HTMLCanvasElement.getContext returns a recording 2D context (`installCanvasStub`). It records the text
//     drawn since the last clearRect, so tests can see whether "Start here" is currently drawn.
//   - The image loaders. `fakeLoadFromUrl` / `fakeLoadFromFile` read the real bundled PNG bytes, decode them with
//     the local PNG decoder, and run the real `prepareImage`. Everything after loading (corner selection,
//     validateCorners, decode, results) is the real production code.

import { ImageLoadError } from '../image/loadImage';
import type { LoadedImage } from '../image/loadImage';
import { prepareImage } from '../image/scale';
import type { RawPixels } from '../image/scale';
import { inflate, readDemoFile } from './nodeFiles';
import { decodePng } from './pngDecoder';
import { originalPoint } from '../types';
import type { OriginalPoint } from '../types';

export interface StubContext {
  readonly canvas: HTMLCanvasElement;
  /** Text drawn since the last clearRect. */
  texts: string[];
  /** Number of drawImage calls (the photo layer). */
  drawImageCalls: number;
  [key: string]: unknown;
}

const contexts = new WeakMap<HTMLCanvasElement, StubContext>();

function makeContext(canvas: HTMLCanvasElement): StubContext {
  const ctx: StubContext = { canvas, texts: [], drawImageCalls: 0 };
  const noop = (): void => undefined;
  for (const name of [
    'save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'stroke', 'fill', 'arc', 'setLineDash',
    'fillRect', 'strokeRect', 'putImageData',
  ]) {
    ctx[name] = noop;
  }
  ctx.clearRect = () => {
    ctx.texts = [];
  };
  ctx.fillText = (text: string) => {
    ctx.texts.push(text);
  };
  ctx.drawImage = () => {
    ctx.drawImageCalls++;
  };
  ctx.measureText = (text: string) => ({ width: text.length * 8 });
  ctx.createImageData = (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
  ctx.getImageData = (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
  return ctx;
}

/** Replaces canvas getContext('2d') with a recording stub. Call once per test file (before rendering). */
export function installCanvasStub(): void {
  HTMLCanvasElement.prototype.getContext = function getContext(this: HTMLCanvasElement, kind: string) {
    if (kind !== '2d') return null;
    let ctx = contexts.get(this);
    if (ctx === undefined) {
      ctx = makeContext(this);
      contexts.set(this, ctx);
    }
    return ctx as unknown as CanvasRenderingContext2D;
  } as unknown as HTMLCanvasElement['getContext'];
}

/** The stub context of a canvas (created on demand). */
export function contextOf(canvas: HTMLCanvasElement): StubContext {
  return canvas.getContext('2d') as unknown as StubContext;
}

// ---------------------------------------------------------------- image loading

export interface FixtureTruth {
  readonly corners: readonly OriginalPoint[];
  readonly width: number;
  readonly height: number;
}

const FIXTURE_STEMS = ['sample-card', 'corrected-card'] as const;
type Stem = (typeof FIXTURE_STEMS)[number];

const pixelCache = new Map<Stem, RawPixels>();

function pixelsFor(stem: Stem): RawPixels {
  let p = pixelCache.get(stem);
  if (p === undefined) {
    p = decodePng(readDemoFile(`${stem}.png`), inflate);
    pixelCache.set(stem, p);
  }
  return p;
}

/** Ground-truth corners (TL, TR, BR, BL) of a bundled fixture, in original pixels. */
export function fixtureTruth(stem: Stem): FixtureTruth {
  const json = JSON.parse(new TextDecoder().decode(readDemoFile(`${stem}.truth.json`))) as {
    width: number;
    height: number;
    corners: { x: number; y: number }[];
  };
  return { width: json.width, height: json.height, corners: json.corners.map((c) => originalPoint(c.x, c.y)) };
}

function toLoaded(pixels: RawPixels): LoadedImage {
  return {
    original: {} as unknown as CanvasImageSource, // the canvas stub never reads it
    width: pixels.width,
    height: pixels.height,
    prepared: prepareImage(pixels),
  };
}

/** Every load the app asked for, in order: a URL or "file:<name>". Reset with `resetLoadLog`. */
export const loadLog: string[] = [];
export function resetLoadLog(): void {
  loadLog.length = 0;
}

export async function fakeLoadFromUrl(url: string): Promise<LoadedImage> {
  loadLog.push(url);
  await Promise.resolve();
  const stem = FIXTURE_STEMS.find((s) => url.endsWith(`demo/${s}.png`));
  if (stem === undefined) throw new ImageLoadError('asset_unavailable');
  return toLoaded(pixelsFor(stem));
}

/** Decodes a File's bytes as a PNG. Anything else (including non-PNG bytes) is "undecodable". */
export async function fakeLoadFromFile(file: File): Promise<LoadedImage> {
  loadLog.push(`file:${file.name}`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    return toLoaded(decodePng(bytes, inflate));
  } catch {
    throw new ImageLoadError('undecodable', file.name);
  }
}

/** A File holding the bytes of a bundled fixture PNG. */
export function fixtureFile(stem: Stem, name: string = `${stem}.png`): File {
  return new File([readDemoFile(`${stem}.png`)], name, { type: 'image/png' });
}

// ---------------------------------------------------------------- keyboard corner placement

/** Reads the active point ("Cursor at x, y." or "Corner at x, y.") from the photo's accessible name. */
export function activePoint(photo: HTMLElement): { kind: 'Cursor' | 'Corner'; x: number; y: number } {
  const m = /(Cursor|Corner) at (-?\d+), (-?\d+)\./.exec(photo.getAttribute('aria-label') ?? '');
  if (m === null) throw new Error(`photo label has no active point: ${photo.getAttribute('aria-label')}`);
  return { kind: m[1] as 'Cursor' | 'Corner', x: Number(m[2]), y: Number(m[3]) };
}
