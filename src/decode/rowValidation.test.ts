import { describe, expect, it } from 'vitest';
import { validateRows } from './rowValidation';
import type { ChoiceClassification } from '../types';

type Spec = string; // 4 chars per row: m marked, . blank, ? uncertain

function build(rows: Spec[]): ChoiceClassification[] {
  const full = [...rows];
  while (full.length < 6) full.push('....');
  return full.flatMap((r) =>
    [...r].map((ch): ChoiceClassification => (ch === 'm' ? 'marked' : ch === '?' ? 'uncertain' : 'blank')),
  );
}

describe('validateRows', () => {
  it('rejects input that is not 24 classifications', () => {
    expect(() => validateRows([])).toThrow(RangeError);
  });

  it('marks all-blank rows blank with no problems', () => {
    const rows = validateRows(build([]));
    for (const r of rows) {
      expect(r.state).toBe('blank');
      expect(r.primaryProblem).toBeUndefined();
      expect(r.secondaryProblems).toEqual([]);
      expect(r.choices).toHaveLength(4);
    }
  });

  it('decodes clean single-mark rows as valid with their Instruction', () => {
    const rows = validateRows(build(['m...', '.m..', '..m.', 'm...', '...m']));
    expect(rows.slice(0, 5).map((r) => r.instruction)).toEqual([
      'Forward', 'Turn_Left', 'Turn_Right', 'Forward', 'Repeat_Previous',
    ]);
    expect(rows[0].state).toBe('valid');
    expect(rows[5].state).toBe('blank');
  });

  it('reports multiple_marks for two marked Choices', () => {
    const rows = validateRows(build(['mm..']));
    expect(rows[0].state).toBe('multiple_marks');
    expect(rows[0].primaryProblem).toBe('multiple_marks');
    expect(rows[0].instruction).toBeUndefined();
    expect(rows[0].explanation).toMatch(/Row 1/);
  });

  it('reports uncertain_mark for an uncertain Choice', () => {
    const rows = validateRows(build(['m...', '.?..']));
    expect(rows[1].primaryProblem).toBe('uncertain_mark');
    expect(rows[1].secondaryProblems).toEqual([]);
    expect(rows[1].explanation).toBeTruthy();
  });

  it('reports marked_after_blank for a marked row after a blank row', () => {
    const rows = validateRows(build(['m...', '....', 'm...']));
    expect(rows[1].state).toBe('blank');
    expect(rows[2].primaryProblem).toBe('marked_after_blank');
    expect(rows[2].secondaryProblems).toEqual([]);
  });

  it('reports repeat_without_action for a leading Repeat_Previous', () => {
    const rows = validateRows(build(['...m']));
    expect(rows[0].primaryProblem).toBe('repeat_without_action');
  });

  it('accepts Repeat_Previous after an action row', () => {
    const rows = validateRows(build(['m...', '...m']));
    expect(rows[1].state).toBe('valid');
    expect(rows[1].instruction).toBe('Repeat_Previous');
  });

  it('reports repeat_without_action when the only earlier row is not decodable', () => {
    const rows = validateRows(build(['mm..', '...m']));
    expect(rows[1].primaryProblem).toBe('repeat_without_action');
  });

  it('combined case: two marked plus one uncertain after a blank row', () => {
    const input = build(['m...', '....', 'mm?.']);
    const rows = validateRows(input);
    expect(rows[2].primaryProblem).toBe('uncertain_mark');
    expect(rows[2].state).toBe('uncertain_mark');
    expect(rows[2].secondaryProblems).toEqual(['multiple_marks', 'marked_after_blank']);
    expect(validateRows(input)[2]).toEqual(rows[2]);
  });

  it('Repeat_Previous after a blank row reports marked_after_blank only', () => {
    const rows = validateRows(build(['....', '...m']));
    expect(rows[1].primaryProblem).toBe('marked_after_blank');
    expect(rows[1].secondaryProblems).toEqual([]);
  });

  it('keeps diagnostics for rows after the first blank row', () => {
    const rows = validateRows(build(['....', '.?..', 'mm..', '..m.', '....', 'm...']));
    expect(rows.map((r) => r.primaryProblem)).toEqual([
      undefined, 'uncertain_mark', 'multiple_marks', 'marked_after_blank', undefined, 'marked_after_blank',
    ]);
    expect(rows[1].secondaryProblems).toEqual(['marked_after_blank']);
    expect(rows[2].secondaryProblems).toEqual(['marked_after_blank']);
  });
});
