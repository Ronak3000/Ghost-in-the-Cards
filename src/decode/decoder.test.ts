import { describe, expect, it } from 'vitest';
import { prepareImage } from '../image/scale';
import { blankPattern, patternFromChoices, renderCard, type RenderOptions } from '../testing/cardRenderer';
import type { AlignmentInputs, DecodedCard } from '../types';
import { decode } from './decoder';

function run(choices: (number | null)[], options: RenderOptions = {}): { card: DecodedCard; rendered: ReturnType<typeof renderCard> } {
  const rendered = renderCard(patternFromChoices(choices), options);
  const inputs: AlignmentInputs = { corners: rendered.groundTruthCorners };
  return { card: decode(prepareImage(rendered.pixels), inputs), rendered };
}

const EXPECTED = [0, 3, 0, null, null, null];
const STATES = ['valid', 'valid', 'valid', 'blank', 'blank', 'blank'];

function expectRowContent(card: DecodedCard): void {
  expect(card.rows.map((r) => r.state)).toEqual(STATES);
  card.rows.forEach((row, r) => {
    row.choices.forEach((c, i) => {
      expect(c.classification, `row ${r} choice ${i}`).toBe(EXPECTED[r] === i ? 'marked' : 'blank');
    });
  });
}

describe('decode', () => {
  it('decodes an identity render to the generated program', () => {
    const { card } = run(EXPECTED);
    expect(card.status).toBe('valid');
    expect(card.program).toEqual({
      instructions: [
        { instruction: 'Forward', sourceRow: 1 },
        { instruction: 'Repeat_Previous', sourceRow: 2 },
        { instruction: 'Forward', sourceRow: 3 },
      ],
    });
    expectRowContent(card);
  });

  it('decodes a rotated, tilted, shaded, downscaled render to the same Row_Content', () => {
    const { card, rendered } = run(EXPECTED, {
      rotationDeg: 20,
      tiltDeg: 15,
      brightnessGradient: 0.3,
      scale: 0.5,
    });
    expect(card.status).toBe('valid');
    expect(card.program?.instructions.map((i) => i.instruction)).toEqual(['Forward', 'Repeat_Previous', 'Forward']);
    expectRowContent(card);
    // mapping is in original (photo) pixels: it agrees with the generating mapping.
    const p = card.mapping.toImage({ x: 0.5, y: 0.5 } as never);
    const q = rendered.mapping.toImage({ x: 0.5, y: 0.5 } as never);
    expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeLessThan(0.5);
  });

  it('gives an empty Program for a blank card', () => {
    const rendered = renderCard(blankPattern());
    const card = decode(prepareImage(rendered.pixels), { corners: rendered.groundTruthCorners });
    expect(card.status).toBe('valid');
    expect(card.program).toEqual({ instructions: [] });
  });

  it('is invalid with no program when a row is marked after a blank row', () => {
    const { card } = run([0, null, 1, null, null, null]);
    expect(card.status).toBe('invalid');
    expect(card.program).toBeUndefined();
    expect('program' in card && card.program !== undefined).toBe(false);
    expect(card.rows[2]!.primaryProblem).toBe('marked_after_blank');
  });

  it('is invalid when the first marked row is Repeat_Previous', () => {
    const { card } = run([3, null, null, null, null, null]);
    expect(card.status).toBe('invalid');
    expect(card.program).toBeUndefined();
    expect(card.rows[0]!.primaryProblem).toBe('repeat_without_action');
  });
});
