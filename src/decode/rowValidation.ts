// Row validation: pure mapping from 24 Choice classifications to six RowResults (Requirements 5.2 to 5.11, 5.15).
import { CARD_LAYOUT, CHOICE_ORDER } from '../card/cardLayout';
import type { ChoiceIndex } from '../card/cardLayout';
import type { CardReadingProblem, ChoiceClassification, ChoiceResult, Instruction, RowResult } from '../types';

/** Problem_Precedence: the first applicable condition is the Primary_Problem. */
export const PROBLEM_PRECEDENCE: readonly CardReadingProblem[] = [
  'uncertain_mark',
  'multiple_marks',
  'marked_after_blank',
  'repeat_without_action',
];

export type SixRows = [RowResult, RowResult, RowResult, RowResult, RowResult, RowResult];

/** Plain-language explanation of a Primary_Problem for a 1-based row number. */
export function explainProblem(problem: CardReadingProblem, rowNumber: number): string {
  switch (problem) {
    case 'uncertain_mark':
      return `Row ${rowNumber} has a mark that is too faint or too small to read. Shade one box in this row fully and clearly, or erase it completely.`;
    case 'multiple_marks':
      return `Row ${rowNumber} has more than one shaded box. Each row can have only one shaded box, so erase the extra ones.`;
    case 'marked_after_blank':
      return `Row ${rowNumber} is shaded, but an earlier row is empty. The card is read from the top and stops at the first empty row, so fill the empty row above or erase this row.`;
    case 'repeat_without_action':
      return `Row ${rowNumber} says Repeat Previous, but no earlier row has a Forward, Turn Left, or Turn Right instruction to repeat. Shade a different box in this row, or add an action row above it.`;
  }
}

/**
 * Validates every row. `classifications` holds 24 entries in row-major order
 * (row 0 Forward, Turn_Left, Turn_Right, Repeat_Previous, then row 1, and so on).
 * Diagnostics are produced for all six rows, including rows after the first blank row.
 */
export function validateRows(classifications: readonly ChoiceClassification[]): SixRows {
  if (classifications.length !== 24) {
    throw new RangeError(`validateRows needs 24 classifications, got ${classifications.length}`);
  }

  const choicesOf = (row: number): ChoiceResult[] =>
    ([0, 1, 2, 3] as const).map((c: ChoiceIndex) => ({
      rowIndex: row,
      choiceIndex: c,
      instruction: CHOICE_ORDER[c] as Instruction,
      classification: classifications[row * 4 + c] as ChoiceClassification,
      region: CARD_LAYOUT.choiceRegion(row, c),
    }));

  const rows: RowResult[] = [];
  let firstBlank = -1; // index of the first blank row, -1 if none yet
  let actionSeen = false; // an earlier row decoded as Forward, Turn_Left, or Turn_Right

  for (let row = 0; row < 6; row++) {
    const choices = choicesOf(row);
    const marked = choices.filter((c) => c.classification === 'marked');
    const uncertainCount = choices.filter((c) => c.classification === 'uncertain').length;
    const isBlank = marked.length + uncertainCount === 0;
    const afterBlank = firstBlank !== -1;
    const first = marked[0];

    const applicable = new Set<CardReadingProblem>();
    if (uncertainCount >= 1) applicable.add('uncertain_mark');
    if (marked.length >= 2) applicable.add('multiple_marks');
    if (!isBlank && afterBlank) applicable.add('marked_after_blank');
    if (
      !afterBlank &&
      marked.length === 1 &&
      uncertainCount === 0 &&
      first?.instruction === 'Repeat_Previous' &&
      !actionSeen
    ) {
      applicable.add('repeat_without_action');
    }
    const ordered = PROBLEM_PRECEDENCE.filter((p) => applicable.has(p));
    const primary = ordered[0];

    let result: RowResult;
    if (primary) {
      result = {
        rowIndex: row,
        state: primary,
        primaryProblem: primary,
        secondaryProblems: ordered.slice(1),
        explanation: explainProblem(primary, row + 1),
        choices: choices as RowResult['choices'],
      };
    } else if (isBlank) {
      result = { rowIndex: row, state: 'blank', secondaryProblems: [], choices: choices as RowResult['choices'] };
    } else {
      result = {
        rowIndex: row,
        state: 'valid',
        instruction: first?.instruction,
        secondaryProblems: [],
        choices: choices as RowResult['choices'],
      };
    }
    rows.push(result);

    // A decoded Instruction needs exactly one marked and no uncertain Choice.
    if (marked.length === 1 && uncertainCount === 0 && first && first.instruction !== 'Repeat_Previous') {
      actionSeen = true;
    }
    if (isBlank && firstBlank === -1) firstBlank = row;
  }

  return rows as SixRows;
}
