import { describe, expect, it } from 'vitest';
import { CARD_LAYOUT } from '../card/cardLayout';
import { computeMapping } from './aligner';
import {
  DASH_PATTERNS,
  OUTLINE_LABELS,
  drawChoiceOutline,
  drawCorners,
  drawNumberedCorners,
  drawStartHere,
  outlineQuad,
  type OutlineKind,
  type OverlayContext,
} from './highlighter';
import { cardRect, originalPoint } from '../types';
import type { OriginalPoint, Quad } from '../types';

const corners = [originalPoint(100, 200), originalPoint(1100, 200), originalPoint(1100, 1200), originalPoint(100, 1200)] as Quad<OriginalPoint>;
const mapping = computeMapping(corners); // axis-aligned: x = 100 + 1000u, y = 200 + 1000v

function recorder(width: number, height: number) {
  const calls: { name: string; args: unknown[] }[] = [];
  const state: Record<string, unknown> = {};
  const ctx = new Proxy(
    { canvas: { width, height } } as Record<string, unknown>,
    {
      get(target, prop: string) {
        if (prop in target) return target[prop];
        if (prop === 'measureText') return (t: string) => ({ width: t.length * 7 });
        return (...args: unknown[]) => void calls.push({ name: prop, args: [...args] });
      },
      set(target, prop: string, value) {
        target[prop] = value;
        calls.push({ name: `set:${prop}`, args: [value] });
        state[prop] = value;
        return true;
      },
    },
  ) as unknown as OverlayContext;
  return { ctx, calls };
}

describe('outlineQuad', () => {
  it('maps a region through the mapping in TL, TR, BR, BL order', () => {
    const q = outlineQuad(mapping, cardRect(0.1, 0.2, 0.3, 0.1));
    const expected = [[200, 400], [500, 400], [500, 500], [200, 500]];
    q.forEach((p, i) => {
      expect(p.x).toBeCloseTo(expected[i]![0]!, 6);
      expect(p.y).toBeCloseTo(expected[i]![1]!, 6);
    });
  });

  it('draws a CARD_LAYOUT choice region at the mapped location', () => {
    const r = CARD_LAYOUT.choiceRegion(0, 0);
    const q = outlineQuad(mapping, r);
    expect(q[0].x).toBeCloseTo(100 + 1000 * r.x, 6);
    expect(q[2].y).toBeCloseTo(200 + 1000 * (r.y + r.height), 6);
  });
});

describe('drawChoiceOutline', () => {
  const kinds: OutlineKind[] = ['marked', 'blank', 'uncertain'];
  const region = CARD_LAYOUT.choiceRegion(1, 2);

  it('uses a distinct dash pattern and the matching text label per classification', () => {
    const patterns = new Set<string>();
    for (const kind of kinds) {
      const { ctx, calls } = recorder(2000, 2000);
      drawChoiceOutline(ctx, mapping, region, { kind });
      const dashes = calls.filter((c) => c.name === 'setLineDash').map((c) => (c.args[0] as number[]).join(','));
      const mainDash = dashes[1]!; // second call is the black outline; first is the solid halo
      patterns.add(mainDash);
      expect(mainDash).toBe(DASH_PATTERNS[kind].map((d) => d * 4).join(',')); // 2 px * scale 2
      const texts = calls.filter((c) => c.name === 'fillText').map((c) => c.args[0]);
      expect(texts).toEqual([OUTLINE_LABELS[kind]]);
    }
    expect(patterns.size).toBe(3);
  });

  it('strokes the mapped quad corners', () => {
    const { ctx, calls } = recorder(1000, 1000);
    drawChoiceOutline(ctx, mapping, region, { kind: 'marked' });
    const q = outlineQuad(mapping, region);
    const moves = calls.filter((c) => c.name === 'moveTo');
    expect(moves[0]!.args).toEqual([q[0].x, q[0].y]);
  });

  it('scales line width and font with the photo size', () => {
    const small = recorder(1000, 1000);
    const big = recorder(4000, 3000);
    drawChoiceOutline(small.ctx, mapping, region, { kind: 'marked' });
    drawChoiceOutline(big.ctx, mapping, region, { kind: 'marked' });
    const widths = (r: typeof small) => r.calls.filter((c) => c.name === 'set:lineWidth').map((c) => c.args[0] as number);
    expect(widths(big)[1]).toBe(4 * widths(small)[1]!);
    const font = (r: typeof small) => String(r.calls.find((c) => c.name === 'set:font')!.args[0]);
    expect(font(small)).toContain('12px');
    expect(font(big)).toContain('48px');
  });
});

describe('drawNumberedCorners', () => {
  it('labels corners 1 to 4 and marks only the selected one with a dashed ring and text', () => {
    const { ctx, calls } = recorder(1000, 1000);
    const pts = [originalPoint(100, 100), originalPoint(900, 100), originalPoint(900, 900), originalPoint(100, 900)];
    drawNumberedCorners(ctx, pts, { unit: 2, selected: 1 });
    expect(calls.filter((c) => c.name === 'fillText').map((c) => c.args[0])).toEqual(['1', '2 (selected)', '3', '4']);
    expect(calls.filter((c) => c.name === 'setLineDash' && (c.args[0] as number[]).length > 0)).toHaveLength(1);
  });

  it('draws the rings at the given points', () => {
    const { ctx, calls } = recorder(1000, 1000);
    drawNumberedCorners(ctx, [originalPoint(300, 400)], { unit: 1 });
    expect(calls.find((c) => c.name === 'arc')!.args.slice(0, 2)).toEqual([300, 400]);
  });

  it('drawStartHere accepts a scale override', () => {
    const a = recorder(1000, 1000);
    const b = recorder(1000, 1000);
    drawStartHere(a.ctx, originalPoint(400, 500));
    drawStartHere(b.ctx, originalPoint(400, 500), 3);
    expect(a.calls.filter((c) => c.name === 'lineTo')[0]!.args).not.toEqual(b.calls.filter((c) => c.name === 'lineTo')[0]!.args);
  });
});

describe('drawCorners and drawStartHere', () => {
  it('draws one labelled mark per corner at the given points', () => {
    const { ctx, calls } = recorder(1000, 1000);
    drawCorners(ctx, corners);
    const arcs = calls.filter((c) => c.name === 'arc');
    expect(arcs.slice(0, 1)[0]!.args.slice(0, 2)).toEqual([100, 200]);
    expect(calls.filter((c) => c.name === 'fillText').map((c) => c.args[0])).toEqual([
      'Corner TL', 'Corner TR', 'Corner BR', 'Corner BL',
    ]);
  });

  it('labels the start point "Start here"', () => {
    const { ctx, calls } = recorder(1000, 1000);
    drawStartHere(ctx, originalPoint(400, 500));
    expect(calls.filter((c) => c.name === 'fillText').map((c) => c.args[0])).toEqual(['Start here']);
    expect(calls.find((c) => c.name === 'moveTo')!.args).toEqual([400, 500]);
  });
});
