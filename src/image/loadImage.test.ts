import { describe, expect, it } from 'vitest';
import {
  ImageLoadError,
  imageLoadErrorMessage,
  isSupportedImageFile,
  loadImageFromBlob,
  loadImageFromUrl,
  supportedMimeFor,
} from './loadImage';

describe('supportedMimeFor', () => {
  it('accepts JPEG, PNG, and WebP by MIME type', () => {
    expect(supportedMimeFor('image/jpeg', 'a')).toBe('image/jpeg');
    expect(supportedMimeFor('image/jpg', 'a')).toBe('image/jpeg');
    expect(supportedMimeFor('image/png', 'a')).toBe('image/png');
    expect(supportedMimeFor('IMAGE/WEBP', 'a')).toBe('image/webp');
  });

  it('falls back to the extension only when the type is empty', () => {
    expect(supportedMimeFor('', 'IMG_1.JPG')).toBe('image/jpeg');
    expect(supportedMimeFor('', 'x.webp')).toBe('image/webp');
    expect(supportedMimeFor('', 'x.png')).toBe('image/png');
    expect(supportedMimeFor('application/pdf', 'x.png')).toBeNull();
  });

  it('rejects other types and extensionless names', () => {
    expect(isSupportedImageFile({ type: 'image/gif', name: 'a.gif' })).toBe(false);
    expect(isSupportedImageFile({ type: '', name: 'photo' })).toBe(false);
    expect(isSupportedImageFile({ type: 'text/plain', name: 'a.txt' })).toBe(false);
  });
});

describe('ImageLoadError', () => {
  it('names the problem and offers photo upload and "Try a sample card"', () => {
    const e = new ImageLoadError('undecodable', 'bad.jpg');
    expect(e).toBeInstanceOf(Error);
    expect(e.reason).toBe('undecodable');
    expect(e.message).toContain('bad.jpg');
    expect(e.message).toContain('could not be opened');
    expect(e.message).toContain('Try a sample card');
    expect(e.message).toContain('upload');
    expect(e.actions).toEqual(['upload_photo', 'try_sample_card']);
  });

  it('has a distinct message per reason', () => {
    const msgs = (['unsupported_type', 'undecodable', 'asset_unavailable'] as const).map((r) =>
      imageLoadErrorMessage(r),
    );
    expect(new Set(msgs).size).toBe(3);
    for (const m of msgs) expect(m).toContain('Try a sample card');
  });
});

describe('loading without a browser decoder', () => {
  it('rejects an unsupported file type before decoding', async () => {
    const blob = new Blob(['hi'], { type: 'application/pdf' });
    await expect(loadImageFromBlob(blob, 'doc.pdf')).rejects.toMatchObject({ reason: 'unsupported_type' });
  });

  it('reports an unavailable sample asset when the fetch fails or is not ok', async () => {
    const failing = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    await expect(loadImageFromUrl('/demo/sample-card.png', failing)).rejects.toMatchObject({
      reason: 'asset_unavailable',
    });
    const notFound = (async () => new Response('', { status: 404 })) as unknown as typeof fetch;
    await expect(loadImageFromUrl('/demo/sample-card.png', notFound)).rejects.toMatchObject({
      reason: 'asset_unavailable',
    });
  });

  it('fetches with a GET and no body or credentials', async () => {
    let seen: RequestInit | undefined;
    const spy = (async (_u: unknown, init?: RequestInit) => {
      seen = init;
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    await loadImageFromUrl('/demo/sample-card.png', spy).catch(() => undefined);
    expect(seen?.method).toBe('GET');
    expect(seen?.body).toBeUndefined();
    expect(seen?.credentials).toBe('omit');
  });

  it('reports undecodable (not a crash) when a supported type has no browser to decode it', async () => {
    const blob = new Blob(['not an image'], { type: 'image/png' });
    await expect(loadImageFromBlob(blob, 'broken.png')).rejects.toBeInstanceOf(ImageLoadError);
  });
});
