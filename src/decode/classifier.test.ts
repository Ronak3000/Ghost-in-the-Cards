import { describe, expect, it } from 'vitest';
import { CARD_LAYOUT } from '../card/cardLayout';
import type { CardToWorkingMapping, WorkingPixels } from '../types';
import { classifyChoice, classifyChoices, classifyFraction, DEFAULT_THRESHOLDS } from './classifier';

const SIZE = 340; // 2 px per mm
const mapping = {
  toImage: (p: { x: number; y: number }) => ({ x: p.x * SIZE, y: p.y * SIZE }),
  toCard: (p: { x: number; y: number }) => ({ x: p.x / SIZE, y: p.y / SIZE }),
} as unknown as CardToWorkingMapping;

interface Paint {
  gradient?: number; // brightness falls linearly from 1 (left) to 1 - gradient (right)
  outlines?: boolean;
  /** widthShare: shade only a centered vertical band of this share of the Choice width. */
  fill?: { row: number; choice: number; ratio: number; coverage?: number; widthShare?: number };
}

function render({ gradient = 0, outlines = true, fill }: Paint): WorkingPixels {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  const light = (x: number) => 1 - gradient * (x / SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const v = Math.round(240 * light(x));
      data.set([v, v, v, 255], (y * SIZE + x) * 4);
    }
  }
  const px = (x: number, y: number, v: number) => data.set([v, v, v, 255], (y * SIZE + x) * 4);
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 4; c++) {
      const g = CARD_LAYOUT.choiceRegion(r, c as 0 | 1 | 2 | 3);
      const x0 = Math.round(g.x * SIZE);
      const y0 = Math.round(g.y * SIZE);
      const x1 = Math.round((g.x + g.width) * SIZE) - 1;
      const y1 = Math.round((g.y + g.height) * SIZE) - 1;
      if (outlines) {
        for (let x = x0; x <= x1; x++) {
          px(x, y0, 0);
          px(x, y1, 0);
        }
        for (let y = y0; y <= y1; y++) {
          px(x0, y, 0);
          px(x1, y, 0);
        }
      }
      if (fill && fill.row === r && fill.choice === c) {
        // Shade the interior up to 2 px short of the outline (a student who stays roughly inside the box).
        const half = ((fill.widthShare ?? 1) * (x1 - x0 + 1)) / 2;
        const mid = (x0 + x1 + 1) / 2;
        for (let y = y0 + 2; y <= y1 - 2; y++) {
          for (let x = x0 + 2; x <= x1 - 2; x++) {
            if (Math.abs(x + 0.5 - mid) > half) continue;
            if ((x + y) % 10 < (fill.coverage ?? 1) * 10) px(x, y, Math.round(240 * light(x) * fill.ratio));
          }
        }
      }
    }
  }
  return { width: SIZE, height: SIZE, data };
}

describe('classifyFraction', () => {
  // Task 10.16 changed this test: it asserted that 0.35 is marked, the old threshold. A firm scribble across 40
  // percent of the Choice width measures 0.45, and Requirement 5.19 requires it to be uncertain.
  it('uses inclusive outer bounds and an exclusive uncertain band', () => {
    const t = DEFAULT_THRESHOLDS;
    expect(classifyFraction(t.markedMinDarkFraction)).toBe('marked');
    expect(classifyFraction(t.blankMaxDarkFraction)).toBe('blank');
    expect(classifyFraction((t.markedMinDarkFraction + t.blankMaxDarkFraction) / 2)).toBe('uncertain');
    expect(classifyFraction(0.45)).toBe('uncertain'); // the 40 percent scribble (Requirement 5.19)
  });

  it('never calls an area blank when its mean is clearly darker than paper (Requirement 5.19)', () => {
    const t = DEFAULT_THRESHOLDS;
    expect(classifyFraction(0, t, t.blankMinLuminanceRatio)).toBe('blank');
    expect(classifyFraction(0, t, 0.8)).toBe('uncertain');
    expect(classifyFraction(1, t, 0.4)).toBe('marked');
  });
});

describe('classifyChoice', () => {
  it('reads printed outlines alone as blank for all 24 regions', () => {
    const all = classifyChoices(render({}), mapping);
    expect(all).toHaveLength(24);
    expect(all.every((c) => c.classification === 'blank' && c.darkFraction === 0)).toBe(true);
  });

  // Task 10.16 changed one expectation here: under the shared 0.55 rule this shading was 'blank'. Shading at 0.6 of
  // paper is clearly darker than the paper, and Requirement 5.19 says such a Choice is uncertain, not blank. The
  // per-pixel point of the test stays: the 0.55 rule counts no pixel, so it can never reach marked.
  it('counts graphite at 0.6 of paper luminance as marked, where the shared 0.55 rule would not', () => {
    const img = render({ fill: { row: 1, choice: 2, ratio: 0.6 } });
    const res = classifyChoice(img, mapping, 1, 2);
    expect(res.classification).toBe('marked');
    expect(res.instruction).toBe('Turn_Right');
    const strict = classifyChoice(img, mapping, 1, 2, { darkRatio: 0.55 });
    expect(strict.darkFraction).toBe(0);
    expect(strict.classification).toBe('uncertain');
    expect(classifyChoice(img, mapping, 1, 1).classification).toBe('blank');
  });

  it('classifies a light scribble as uncertain', () => {
    const img = render({ fill: { row: 0, choice: 0, ratio: 0.5, coverage: 0.2 } });
    expect(classifyChoice(img, mapping, 0, 0).classification).toBe('uncertain');
  });

  it('classifies light shading at 0.8 of paper across the Choice as uncertain, not blank (Requirement 5.19)', () => {
    const res = classifyChoice(render({ fill: { row: 2, choice: 1, ratio: 0.8 } }), mapping, 2, 1);
    expect(res.darkFraction).toBe(0); // no pixel reaches the per-pixel pencil rule
    expect(res.luminanceRatio).toBeCloseTo(0.8, 2);
    expect(res.classification).toBe('uncertain');
  });

  it('classifies firm shading across only 40 percent of the Choice width as uncertain (Requirement 5.19)', () => {
    const res = classifyChoice(render({ fill: { row: 3, choice: 2, ratio: 0.35, widthShare: 0.4 } }), mapping, 3, 2);
    expect(res.darkFraction).toBeGreaterThan(DEFAULT_THRESHOLDS.blankMaxDarkFraction);
    expect(res.darkFraction).toBeLessThan(DEFAULT_THRESHOLDS.markedMinDarkFraction);
    expect(res.classification).toBe('uncertain');
  });

  it('is unaffected by a 40 percent brightness gradient', () => {
    const img = render({ gradient: 0.4, fill: { row: 4, choice: 3, ratio: 0.6 } });
    const all = classifyChoices(img, mapping);
    expect(all.filter((c) => c.classification === 'marked').map((c) => [c.rowIndex, c.choiceIndex])).toEqual([[4, 3]]);
    expect(all.filter((c) => c.classification === 'blank')).toHaveLength(23);
  });

  it('ignores pixels outside every Choice region', () => {
    const base = render({ fill: { row: 2, choice: 1, ratio: 0.6 } });
    const changed = { ...base, data: new Uint8ClampedArray(base.data) };
    const inside = (x: number, y: number) => {
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 4; c++) {
          const g = CARD_LAYOUT.choiceRegion(r, c as 0 | 1 | 2 | 3);
          if (x >= g.x * SIZE - 1 && x <= (g.x + g.width) * SIZE + 1 && y >= g.y * SIZE - 1 && y <= (g.y + g.height) * SIZE + 1)
            return true;
        }
      }
      return false;
    };
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (!inside(x, y)) changed.data.set([0, 0, 0, 255], (y * SIZE + x) * 4);
      }
    }
    expect(classifyChoices(changed, mapping)).toEqual(classifyChoices(base, mapping));
  });
});
