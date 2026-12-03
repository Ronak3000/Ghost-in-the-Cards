import { describe, expect, it } from 'vitest';
import { CARD_LAYOUT as L, type CornerName } from './cardLayout';
import { buildWorksheetElements, renderWorksheet, type WorksheetElement } from './renderWorksheet';
import { cardPoint } from '../types';

const els = buildWorksheetElements();
const rects = els.filter((e): e is Extract<WorksheetElement, { kind: 'rect' }> => e.kind === 'rect');
const texts = els.filter((e): e is Extract<WorksheetElement, { kind: 'text' }> => e.kind === 'text');
const scan = L.scanArea();
const corners: CornerName[] = ['top_left', 'top_right', 'bottom_right', 'bottom_left'];
const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;

// Conservative text bounding box in mm (average glyph width 0.6 em).
function textBox(t: Extract<WorksheetElement, { kind: 'text' }>) {
  const w = t.text.length * t.sizeMm * 0.6;
  const x = t.anchor === 'middle' ? t.at.x - w / 2 : t.at.x;
  return { x, y: t.at.y - t.sizeMm * 0.8, width: w, height: t.sizeMm };
}

describe('renderWorksheet (card only)', () => {
  it('draws 6 rows x 4 Choices at the layout positions', () => {
    const choices = rects.filter((r) => r.role === 'choice');
    expect(choices).toHaveLength(24);
    for (const c of choices) {
      const region = L.choiceRegion(c.rowIndex!, c.choiceIndex as 0 | 1 | 2 | 3);
      const tl = L.cardToWorksheet(cardPoint(region.x, region.y));
      expect(close(c.rect.x, tl.x) && close(c.rect.y, tl.y)).toBe(true);
    }
    expect(texts.filter((t) => t.role === 'row_number').map((t) => t.text)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(texts.filter((t) => t.role === 'choice_label').slice(0, 4).map((t) => t.text)).toEqual([
      'Forward',
      'Turn Left',
      'Turn Right',
      'Repeat Previous',
    ]);
  });

  it('places solid black markers with outer corners on the Scan_Area corners', () => {
    const markers = rects.filter((r) => r.role === 'corner_marker');
    expect(markers).toHaveLength(4);
    for (const m of markers) {
      expect(m.fill).toBe('black');
      const outer = L.cardToWorksheet(L.alignmentPoint(m.corner!));
      const ox = m.corner === 'top_right' || m.corner === 'bottom_right' ? m.rect.x + m.rect.width : m.rect.x;
      const oy = m.corner === 'bottom_left' || m.corner === 'bottom_right' ? m.rect.y + m.rect.height : m.rect.y;
      expect(close(ox, outer.x) && close(oy, outer.y)).toBe(true);
    }
    expect(new Set(markers.map((m) => m.corner))).toEqual(new Set(corners));
  });

  it('draws a Top_Indicator bar distinct from the markers', () => {
    const bar = rects.find((r) => r.role === 'top_indicator')!;
    expect(bar.fill).toBe('black');
    expect(bar.rect.width).toBeGreaterThan(8);
  });

  it('keeps all drawing inside the Scan_Area and all text outside every Choice', () => {
    for (const r of rects.filter((r) => r.role !== 'page')) {
      expect(r.rect.x).toBeGreaterThanOrEqual(scan.x - 1e-9);
      expect(r.rect.y).toBeGreaterThanOrEqual(scan.y - 1e-9);
      expect(r.rect.x + r.rect.width).toBeLessThanOrEqual(scan.x + scan.width + 1e-9);
      expect(r.rect.y + r.rect.height).toBeLessThanOrEqual(scan.y + scan.height + 1e-9);
    }
    const choices = rects.filter((r) => r.role === 'choice').map((r) => r.rect);
    for (const t of texts) {
      const b = textBox(t);
      expect(b.x).toBeGreaterThanOrEqual(scan.x);
      expect(b.x + b.width).toBeLessThanOrEqual(scan.x + scan.width);
      for (const c of choices) {
        const hit = b.x < c.x + c.width && c.x < b.x + b.width && b.y < c.y + c.height && c.y < b.y + b.height;
        expect(hit, `"${t.text}" overlaps a Choice`).toBe(false);
      }
    }
  });

  it('shows a worked example with exactly one shaded box and uses only black and white', () => {
    const mini = rects.filter((r) => r.role === 'example_choice');
    expect(mini).toHaveLength(4);
    expect(mini.filter((r) => r.fill === 'black')).toHaveLength(1);
    for (const r of rects) {
      expect(['black', 'white']).toContain(r.fill);
      if (r.stroke) expect(r.stroke).toBe('black');
    }
    const svg = renderWorksheet();
    expect(svg).toMatch(/^<svg /);
    expect(svg).not.toMatch(/#[0-9a-fA-F]{3,6}|rgb\(/);
  });
});
