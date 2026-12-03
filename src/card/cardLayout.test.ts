import { describe, expect, it } from 'vitest';
import { CARD_LAYOUT as L, type CornerName, type EdgeName } from './cardLayout';
import type { CardRect, WorksheetRect } from '../types';

const S = 170;
const corners: CornerName[] = ['top_left', 'top_right', 'bottom_right', 'bottom_left'];
const edges: EdgeName[] = ['top', 'right', 'bottom', 'left'];

type R = { x: number; y: number; width: number; height: number };
const overlap = (a: R, b: R) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
/** Gap in mm between two card rects (0 if touching or overlapping). */
const gapMm = (a: CardRect, b: CardRect) => {
  const dx = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), 0);
  const dy = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height), 0);
  return Math.hypot(dx, dy) * S;
};
const inUnit = (r: R) =>
  r.x >= -1e-12 && r.y >= -1e-12 && r.x + r.width <= 1 + 1e-12 && r.y + r.height <= 1 + 1e-12;

const choices: CardRect[] = [];
for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) choices.push(L.choiceRegion(r, c as 0 | 1 | 2 | 3));

describe('CARD_LAYOUT', () => {
  it('maps the Scan_Area to Worksheet (10,10)-(180,180) and round-trips', () => {
    const p = L.cardToWorksheet(L.alignmentPoint('bottom_right'));
    expect([p.x, p.y]).toEqual([180, 180]);
    expect(L.scanArea()).toEqual({ x: 10, y: 10, width: 170, height: 170 });
    const q = L.worksheetToCard(L.cardToWorksheet({ x: 0.3, y: 0.7 } as never));
    expect(q.x).toBeCloseTo(0.3, 12);
    expect(q.y).toBeCloseTo(0.7, 12);
  });

  it('places markers flush in the corners with outer-corner alignment points', () => {
    for (const c of corners) {
      const m = L.cornerMarkerRegion(c);
      expect(m.width * S).toBeCloseTo(8, 9);
      const a = L.alignmentPoint(c);
      expect(a.x === m.x || a.x === m.x + m.width).toBe(true);
      expect(a.y === m.y || a.y === m.y + m.height).toBe(true);
      expect(a.x === 0 || a.x === 1).toBe(true);
      expect(a.y === 0 || a.y === 1).toBe(true);
    }
  });

  it('keeps all card parts inside the unit square and clear of the indicator areas', () => {
    const parts: CardRect[] = [...choices, L.workedExampleRegion(), L.headerRegion()];
    for (let r = 0; r < 6; r++) parts.push(L.rowRegion(r as 0));
    for (const p of parts) expect(inUnit(p)).toBe(true);
    const bar = L.topIndicatorBar();
    expect(bar.width * S).toBeCloseTo(44, 9);
    for (const p of [...choices, L.workedExampleRegion()]) {
      expect(gapMm(p, bar)).toBeGreaterThanOrEqual(4 - 1e-9);
      for (const e of edges) expect(gapMm(p, L.topIndicatorSamplingRegion(e))).toBeGreaterThanOrEqual(4 - 1e-9);
    }
    for (const e of edges) {
      const s = L.topIndicatorSamplingRegion(e);
      for (const c of corners) expect(overlap(s, L.cornerMarkerRegion(c))).toBe(false);
      for (let r = 0; r < 6; r++) expect(overlap(s, L.rowRegion(r as 0))).toBe(false);
      expect(overlap(s, bar) && e !== 'top').toBe(false);
    }
    const top = L.topIndicatorSamplingRegion('top');
    expect(top.x).toBeGreaterThanOrEqual(bar.x);
    expect(top.x + top.width).toBeLessThanOrEqual(bar.x + bar.width);
    expect(top.y + top.height).toBeLessThanOrEqual(bar.y + bar.height);
  });

  it('places the Top_Indicator paper strips on unprinted paper beside each sampling region, whichever edge has the bar', () => {
    const bar = L.topIndicatorBar();
    // The bar zone of every edge: the bar turned by quarter turns about the card center.
    const turn = (r: CardRect): CardRect => ({ x: 1 - r.y - r.height, y: r.x, width: r.height, height: r.width }) as CardRect;
    const barZones = [bar, turn(bar), turn(turn(bar)), turn(turn(turn(bar)))];
    const printed: CardRect[] = [...choices, L.workedExampleRegion(), L.headerRegion(), ...barZones];
    for (let r = 0; r < 6; r++) printed.push(L.rowRegion(r as 0));
    for (const c of corners) printed.push(L.cornerMarkerRegion(c));
    for (const e of edges) {
      const s = L.topIndicatorSamplingRegion(e);
      const strips = L.topIndicatorPaperRegions(e);
      for (const p of strips) {
        expect(inUnit(p)).toBe(true);
        for (const q of printed) expect(gapMm(p, q), `${e} strip`).toBeGreaterThanOrEqual(4 - 1e-9);
        for (const f of edges) expect(overlap(p, L.topIndicatorSamplingRegion(f))).toBe(false);
        // Same depth from the edge as the sampling region, beside it along the edge.
        if (e === 'top' || e === 'bottom') expect([p.y, p.height]).toEqual([s.y, s.height]);
        else expect([p.x, p.width]).toEqual([s.x, s.width]);
      }
    }
  });

  it('keeps text areas outside every Choice and Worksheet-only regions below the Scan_Area', () => {
    for (const ch of choices) {
      expect(overlap(ch, L.headerRegion())).toBe(false);
      expect(overlap(ch, L.workedExampleRegion())).toBe(false);
    }
    const below: WorksheetRect[] = [L.printedMazeRegion(), L.ghostStartInfoRegion(), L.predictRunFixRegion()];
    for (const w of below) {
      expect(w.y).toBeGreaterThanOrEqual(186);
      expect(w.y + w.height).toBeLessThanOrEqual(260);
      expect(w.x + w.width).toBeLessThanOrEqual(190);
    }
  });
});
