// Input layer: turns a Blob (an uploaded file or a fetched static asset) into the original bitmap and a
// PreparedImage. Upload and sample-asset paths share `loadImageFromBlob`, so the same bytes give the same
// result. The original bitmap is never modified. No image data is sent over the network: files are read
// locally, and the only fetch is for a bundled same-origin static asset.

import type { PreparedImage } from '../types';
import { prepareImage } from './scale';

export const SUPPORTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const SUPPORTED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const;

export type ImageLoadErrorReason = 'unsupported_type' | 'undecodable' | 'asset_unavailable';

/** Actions the UI offers next to the message (Requirement 2.2). */
export const IMAGE_LOAD_ERROR_ACTIONS = ['upload_photo', 'try_sample_card'] as const;
export type ImageLoadErrorAction = (typeof IMAGE_LOAD_ERROR_ACTIONS)[number];

/** Typed error carrying a plain-language message. The UI renders `message` and offers `actions`. */
export class ImageLoadError extends Error {
  readonly reason: ImageLoadErrorReason;
  readonly actions: readonly ImageLoadErrorAction[] = IMAGE_LOAD_ERROR_ACTIONS;

  constructor(reason: ImageLoadErrorReason, fileName?: string) {
    super(imageLoadErrorMessage(reason, fileName));
    this.name = 'ImageLoadError';
    this.reason = reason;
  }
}

/** Plain-language message naming the problem, and pointing to photo upload and "Try a sample card". */
export function imageLoadErrorMessage(reason: ImageLoadErrorReason, fileName?: string): string {
  const subject = fileName ? `The file "${fileName}"` : 'That file';
  const next = 'Choose a different photo to upload, or use "Try a sample card".';
  switch (reason) {
    case 'unsupported_type':
      return `${subject} is not a photo type this app can read. Use a JPEG, PNG, or WebP image. ${next}`;
    case 'undecodable':
      return `${subject} could not be opened as an image. It may be damaged or not really a photo. ${next}`;
    case 'asset_unavailable':
      return `The sample card could not be loaded. ${next}`;
  }
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

/** MIME type for a supported image, from the declared type or (when the type is empty) the file name. */
export function supportedMimeFor(type: string, name: string): string | null {
  const t = type.trim().toLowerCase();
  if (t !== '') {
    const normalized = t === 'image/jpg' ? 'image/jpeg' : t;
    return (SUPPORTED_MIME_TYPES as readonly string[]).includes(normalized) ? normalized : null;
  }
  switch (extensionOf(name)) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    default:
      return null;
  }
}

export function isSupportedImageFile(file: { type: string; name: string }): boolean {
  return supportedMimeFor(file.type, file.name) !== null;
}

/** The result of loading: the displayable original (never modified) plus the decoding input. */
export interface LoadedImage {
  /** The original photo as drawn on screen, EXIF orientation applied. Do not draw into it. */
  readonly original: CanvasImageSource;
  /** Displayed width and height of the original, in original pixels (equal to `prepared.original`). */
  readonly width: number;
  readonly height: number;
  readonly prepared: PreparedImage;
}

interface DecodedSurface {
  source: CanvasImageSource;
  width: number;
  height: number;
}

async function decodeWithBitmap(blob: Blob): Promise<DecodedSurface | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    return { source: bitmap, width: bitmap.width, height: bitmap.height };
  } catch {
    return null;
  }
}

/** Fallback: an <img> from a local object URL. Browsers apply EXIF orientation to <img> by default. */
async function decodeWithImgElement(blob: Blob): Promise<DecodedSurface> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const width = img.naturalWidth;
    const height = img.naturalHeight;
    if (!(width >= 1 && height >= 1)) throw new Error('empty image');
    // Copy to a canvas so the object URL can be released while the original stays displayable.
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    ctx.drawImage(img, 0, 0);
    return { source: canvas, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function readPixels(surface: DecodedSurface): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = surface.width;
  canvas.height = surface.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no 2d context');
  ctx.drawImage(surface.source, 0, 0);
  return ctx.getImageData(0, 0, surface.width, surface.height);
}

/**
 * Single entry point for every Input_Source that has bytes (upload, fetched sample asset).
 * Throws ImageLoadError when the type is unsupported or the bytes cannot be decoded.
 */
export async function loadImageFromBlob(blob: Blob, fileName?: string): Promise<LoadedImage> {
  const name = fileName ?? (blob as Blob & { name?: string }).name ?? '';
  if (supportedMimeFor(blob.type, name) === null) throw new ImageLoadError('unsupported_type', name || undefined);
  try {
    const surface = (await decodeWithBitmap(blob)) ?? (await decodeWithImgElement(blob));
    const pixels = readPixels(surface);
    const prepared = prepareImage(pixels);
    return { original: surface.source, width: surface.width, height: surface.height, prepared };
  } catch {
    throw new ImageLoadError('undecodable', name || undefined);
  }
}

/** Uploaded file. Same code path as any other Blob. */
export function loadImageFromFile(file: File): Promise<LoadedImage> {
  return loadImageFromBlob(file, file.name);
}

/** Fetches a bundled same-origin static asset (a GET for the asset; no image data is sent) and loads it. */
export async function loadImageFromUrl(url: string, fetchFn: typeof fetch = fetch): Promise<LoadedImage> {
  let blob: Blob;
  try {
    const response = await fetchFn(url, { method: 'GET', credentials: 'omit' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    blob = await response.blob();
  } catch {
    throw new ImageLoadError('asset_unavailable');
  }
  const name = url.split(/[?#]/)[0] ?? url;
  // Static servers sometimes omit or misreport the type. Fall back to the extension.
  const mime = supportedMimeFor(blob.type, name) ?? undefined;
  const typed = mime !== undefined && blob.type !== mime ? new Blob([blob], { type: mime }) : blob;
  return loadImageFromBlob(typed, name.split('/').pop());
}
