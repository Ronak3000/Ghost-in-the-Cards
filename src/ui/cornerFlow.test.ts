import { describe, expect, it, vi } from 'vitest';
import { submitCorners, TOP_INDICATOR_NOTICE, type CornerFlowDeps } from './cornerFlow';
import { originalPoint, originalSize, type DecodedCard, type OriginalPoint, type PreparedImage, type Quad } from '../types';
import type { ScaleFactor } from '../types';

const prepared = {
  original: originalSize(1000, 800),
  working: { width: 1, height: 1, data: new Uint8ClampedArray(4) },
  scale: { scaleX: 1, scaleY: 1 } as ScaleFactor,
} as PreparedImage;

const good: Quad<OriginalPoint> = [
  originalPoint(100, 100),
  originalPoint(900, 100),
  originalPoint(900, 700),
  originalPoint(100, 700),
];
const fakeCard = { status: 'invalid' } as unknown as DecodedCard;

function deps(validate: CornerFlowDeps['validate']) {
  const decode = vi.fn(() => fakeCard);
  return { decode, deps: { validate, decode } };
}

describe('submitCorners', () => {
  it('rejects a duplicate tap with a message and retry actions, without decoding', () => {
    const { decode, deps: d } = deps(() => ({ status: 'rejected', reason: 'duplicate_corners' }));
    const r = submitCorners(prepared, good, d);
    expect(r.kind).toBe('rejected');
    if (r.kind !== 'rejected') return;
    expect(r.reason).toBe('duplicate_corners');
    expect(r.message).toMatch(/almost the same place/);
    expect(r.actions).toEqual(['undo_last_corner', 'restart_corners']);
    expect(decode).not.toHaveBeenCalled();
  });

  it('gives each geometry reason a distinct message', () => {
    const reasons = ['duplicate_corners', 'nearly_collinear_corners', 'crossed_corners', 'out_of_order_corners'] as const;
    const messages = reasons.map((reason) => {
      const r = submitCorners(prepared, good, deps(() => ({ status: 'rejected', reason })).deps);
      return r.kind === 'rejected' ? r.message : '';
    });
    expect(new Set(messages).size).toBe(4);
  });

  it('wrong start carries startFrom and names the Start here corner', () => {
    const { decode, deps: d } = deps(() => ({
      status: 'rejected',
      reason: 'wrong_start_corner',
      startFrom: { tappedIndex: 2, point: good[2] },
    }));
    const r = submitCorners(prepared, good, d);
    expect(r.kind).toBe('rejected');
    if (r.kind !== 'rejected') return;
    expect(r.startFrom).toEqual({ tappedIndex: 2, point: good[2], label: 'Start here' });
    expect(r.message).toMatch(/Start here/);
    expect(r.message).toMatch(/third tap/);
    expect(decode).not.toHaveBeenCalled();
  });

  it('decodes once when validation passes and confirmed', () => {
    const { decode, deps: d } = deps(() => ({ status: 'passed', topIndicator: 'confirmed' }));
    const r = submitCorners(prepared, good, d);
    expect(decode).toHaveBeenCalledTimes(1);
    expect(decode).toHaveBeenCalledWith(prepared, { corners: good });
    expect(r).toEqual({ kind: 'decoded', card: fakeCard });
  });

  it('decodes and adds a notice when the top indicator is indeterminate', () => {
    const { decode, deps: d } = deps(() => ({ status: 'passed', topIndicator: 'indeterminate' }));
    const r = submitCorners(prepared, good, d);
    expect(decode).toHaveBeenCalledTimes(1);
    expect(r.kind).toBe('decoded');
    if (r.kind === 'decoded') expect(r.notice).toBe(TOP_INDICATOR_NOTICE);
  });

  it('with real validation, a duplicate tap is rejected and never decoded', () => {
    const dup: Quad<OriginalPoint> = [good[0], good[0], good[2], good[3]];
    const decode = vi.fn(() => fakeCard);
    const r = submitCorners(prepared, dup, { decode });
    expect(r.kind).toBe('rejected');
    expect(decode).not.toHaveBeenCalled();
  });
});
