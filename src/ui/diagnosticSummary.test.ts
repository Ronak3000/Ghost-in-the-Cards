import { describe, expect, it } from 'vitest';
import { validateRows } from '../decode/rowValidation';
import type { ChoiceClassification } from '../types';
import {
  attentionRows,
  cardHeadline,
  changeNoticeText,
  changedRows,
  isEmptyCardResult,
  outlineKindFor,
  programLine,
  programSteps,
  recordDecoded,
  rowContentLabel,
  rowSummaryText,
  secondaryProblemsText,
} from './diagnosticSummary';

function rowsFor(perRow: ChoiceClassification[][]) {
  const flat = perRow.flat();
  while (flat.length < 24) flat.push('blank');
  return validateRows(flat);
}
const B: ChoiceClassification = 'blank';
const M: ChoiceClassification = 'marked';
const U: ChoiceClassification = 'uncertain';

describe('diagnosticSummary', () => {
  it('summarizes valid, blank and problem rows with text, not color', () => {
    const rows = rowsFor([[B, B, M, B], [M, M, B, B], [B, B, B, B]]);
    expect(rowSummaryText(rows[0])).toBe('Row 1: Valid, Turn Right');
    expect(rowSummaryText(rows[1])).toBe('Row 2: Card-reading problem, Multiple marks');
    expect(rowSummaryText(rows[2])).toBe('Row 3: Empty, no instruction');
  });

  it('lists secondary problems', () => {
    const rows = rowsFor([[U, M, M, B]]);
    expect(rows[0].primaryProblem).toBe('uncertain_mark');
    expect(secondaryProblemsText(rows[0])).toContain('Multiple marks');
  });

  it('labels an empty card as empty and an invalid card as a card-reading problem', () => {
    const empty = { status: 'valid' as const, rows: rowsFor([]) };
    expect(isEmptyCardResult(empty)).toBe(true);
    expect(cardHeadline(empty)).toMatch(/empty/i);
    expect(cardHeadline(empty)).not.toMatch(/problem/i);
    const bad = { status: 'invalid' as const, rows: rowsFor([[M, M, B, B]]) };
    expect(isEmptyCardResult(bad)).toBe(false);
    expect(cardHeadline(bad)).toMatch(/Card-reading problem in row 1/);
  });

  it('lists program steps as text and as one line', () => {
    const valid = {
      status: 'valid' as const,
      program: {
        instructions: [
          { instruction: 'Forward' as const, sourceRow: 1 },
          { instruction: 'Repeat_Previous' as const, sourceRow: 2 },
          { instruction: 'Forward' as const, sourceRow: 3 },
        ],
      },
    };
    expect(programLine(valid)).toBe('1 Forward · 2 Repeat Previous · 3 Forward');
    expect(programSteps(valid)[1]).toEqual({ step: 2, sourceRow: 2, text: 'Repeat Previous' });
    expect(programLine({ status: 'invalid', program: undefined })).toBe('');
    expect(programSteps({ status: 'valid', program: { instructions: [] } })).toEqual([]);
  });

  it('finds the rows that need attention', () => {
    const rows = rowsFor([[M, B, B, B], [M, M, B, B]]);
    expect(attentionRows({ rows }).map((r) => r.rowIndex)).toEqual([1]);
  });

  it('reports changed rows by RowContent only, with before and after text', () => {
    const a = rowsFor([[M, B, B, B], [B, M, B, B], [M, B, B, B]]);
    const b = rowsFor([[M, B, B, B], [B, B, M, B], [M, B, B, B]]);
    const changes = changedRows({ rows: a }, { rows: b });
    expect(changes).toEqual([{ row: 2, from: 'Turn Left', to: 'Turn Right' }]);
    expect(changeNoticeText(changes)).toBe('Changed from the previous card: row 2 (Turn Left → Turn Right)');
    expect(changedRows({ rows: a }, { rows: a })).toEqual([]);
    expect(changeNoticeText([])).toMatch(/No rows changed/);
  });

  it('labels problem and empty rows when comparing', () => {
    const a = rowsFor([[M, B, B, B], [B, B, M, B]]);
    const b = rowsFor([[M, B, B, B], [M, M, B, B]]);
    expect(changedRows({ rows: a }, { rows: b })).toEqual([
      { row: 2, from: 'Turn Right', to: 'Card-reading problem: Multiple marks' },
    ]);
    expect(rowContentLabel(rowsFor([])[0])).toBe('Empty');
  });

  it('keeps the other decoded card for comparison and ignores a repeat of the same source', () => {
    const rows = rowsFor([[M, B, B, B]]);
    const entry = (key: string) => ({ key, name: key, rows });
    let h = recordDecoded({}, entry('original'));
    expect(h.other).toBeUndefined();
    h = recordDecoded(h, entry('original'));
    expect(h.other).toBeUndefined();
    h = recordDecoded(h, entry('corrected'));
    expect(h.other?.key).toBe('original');
    h = recordDecoded(h, entry('corrected'));
    expect(h.other?.key).toBe('original');
    h = recordDecoded(h, entry('original'));
    expect(h.latest?.key).toBe('original');
    expect(h.other?.key).toBe('corrected');
  });

  it('maps classifications to outline kinds one to one', () => {
    expect(['marked', 'blank', 'uncertain'].map((c) => outlineKindFor(c as ChoiceClassification))).toEqual([
      'marked',
      'blank',
      'uncertain',
    ]);
  });
});
