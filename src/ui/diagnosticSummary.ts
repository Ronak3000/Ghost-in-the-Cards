// Pure text helpers for the Diagnostic_Screen (Requirements 6.5, 6.6, 5.12, 5.18). No DOM.
import type {
  CardReadingProblem,
  ChoiceClassification,
  DecodedCard,
  Instruction,
  RowContent,
  RowResult,
  RowState,
} from '../types';
import type { OutlineKind } from '../decode/highlighter';

export const INSTRUCTION_TEXT: Readonly<Record<Instruction, string>> = {
  Forward: 'Forward',
  Turn_Left: 'Turn Left',
  Turn_Right: 'Turn Right',
  Repeat_Previous: 'Repeat Previous',
};

export const PROBLEM_TEXT: Readonly<Record<CardReadingProblem, string>> = {
  uncertain_mark: 'Uncertain mark',
  multiple_marks: 'Multiple marks',
  marked_after_blank: 'Marked after an empty row',
  repeat_without_action: 'Repeat with nothing to repeat',
};

export const ROW_STATE_TEXT: Readonly<Record<RowState, string>> = {
  valid: 'Valid',
  blank: 'Empty',
  ...PROBLEM_TEXT,
};

/** The Highlighter outline kind for a Choice classification. */
export function outlineKindFor(c: ChoiceClassification): OutlineKind {
  return c; // 'marked' | 'blank' | 'uncertain' map one to one
}

/** True when the card is valid and its first row is blank: an empty card, not a card-reading problem (5.18). */
export function isEmptyCardResult(card: Pick<DecodedCard, 'status' | 'rows'>): boolean {
  return card.status === 'valid' && card.rows[0].state === 'blank';
}

/** One-line row summary: "Row 3: Valid, Turn Left" or "Row 2: Card-reading problem, Multiple marks". */
export function rowSummaryText(row: RowResult): string {
  const n = row.rowIndex + 1;
  if (row.primaryProblem !== undefined) {
    return `Row ${n}: Card-reading problem, ${PROBLEM_TEXT[row.primaryProblem]}`;
  }
  if (row.state === 'valid' && row.instruction !== undefined) {
    return `Row ${n}: ${ROW_STATE_TEXT.valid}, ${INSTRUCTION_TEXT[row.instruction]}`;
  }
  return `Row ${n}: ${ROW_STATE_TEXT[row.state]}, no instruction`;
}

/** Headline for the whole card. Distinguishes card-reading problems from an empty card. */
export function cardHeadline(card: Pick<DecodedCard, 'status' | 'rows'>): string {
  if (card.status === 'invalid') {
    const bad = card.rows.filter((r) => r.primaryProblem !== undefined).map((r) => r.rowIndex + 1);
    return `Card-reading problem in ${bad.length === 1 ? 'row' : 'rows'} ${bad.join(', ')}. This card cannot be run until it is fixed.`;
  }
  if (isEmptyCardResult(card)) return 'This card is empty: it has no instructions.';
  return 'The card was read successfully.';
}

export interface ProgramStep {
  /** 1-based position in the program. */
  step: number;
  /** 1-based card row the step came from. */
  sourceRow: number;
  text: string;
}

/** Ordered steps of a valid card's program, as text. Empty for an invalid or empty card. */
export function programSteps(card: Pick<DecodedCard, 'status' | 'program'>): ProgramStep[] {
  if (card.status !== 'valid' || card.program === undefined) return [];
  return card.program.instructions.map((p, i) => ({
    step: i + 1,
    sourceRow: p.sourceRow,
    text: INSTRUCTION_TEXT[p.instruction],
  }));
}

/** One-line program, e.g. "1 Forward · 2 Repeat Previous · 3 Forward". */
export function programLine(card: Pick<DecodedCard, 'status' | 'program'>): string {
  return programSteps(card)
    .map((s) => `${s.step} ${s.text}`)
    .join(' · ');
}

/** Rows that need attention: those with a card-reading problem, in row order. */
export function attentionRows(card: Pick<DecodedCard, 'rows'>): RowResult[] {
  return card.rows.filter((r) => r.primaryProblem !== undefined);
}

/** Short text for what a row reads as, used when comparing two cards. */
export function rowContentLabel(row: RowResult): string {
  if (row.primaryProblem !== undefined) return `Card-reading problem: ${PROBLEM_TEXT[row.primaryProblem]}`;
  if (row.state === 'valid' && row.instruction !== undefined) return INSTRUCTION_TEXT[row.instruction];
  return ROW_STATE_TEXT[row.state];
}

function rowContentKey(row: RowResult): string {
  return [row.state, row.instruction ?? '', row.primaryProblem ?? '', row.secondaryProblems.join(',')].join('|');
}

export interface RowChange {
  /** 1-based row number. */
  row: number;
  from: string;
  to: string;
}

/** Rows whose content differs between two decoded cards. Compares RowContent only, never mappings. */
export function changedRows(previous: Pick<RowContent, 'rows'>, current: Pick<RowContent, 'rows'>): RowChange[] {
  const changes: RowChange[] = [];
  for (let i = 0; i < current.rows.length; i++) {
    const before = previous.rows[i];
    const after = current.rows[i];
    if (before === undefined || after === undefined) continue;
    if (rowContentKey(before) !== rowContentKey(after)) {
      changes.push({ row: i + 1, from: rowContentLabel(before), to: rowContentLabel(after) });
    }
  }
  return changes;
}

/** "Changed from the previous card: row 2 (Repeat Previous → Turn Right)", or a no-change sentence. */
export function changeNoticeText(changes: readonly RowChange[]): string {
  if (changes.length === 0) return 'No rows changed from the previous card.';
  const parts = changes.map((c) => `row ${c.row} (${c.from} → ${c.to})`);
  return `Changed from the previous card: ${parts.join('; ')}`;
}

/** A decoded card remembered for comparison. `key` identifies the source (a sample id or an uploaded file). */
export interface DecodedEntry {
  key: string;
  name: string;
  rows: RowContent['rows'];
}

export interface DecodedHistory {
  latest?: DecodedEntry;
  /** The most recent decoded entry with a different key than `latest`. */
  other?: DecodedEntry;
}

/** Records a new decoded entry. `other` is then the card to compare against (it always has a different key). */
export function recordDecoded(history: DecodedHistory, entry: DecodedEntry): DecodedHistory {
  if (history.latest !== undefined && history.latest.key !== entry.key) {
    return { latest: entry, other: history.latest };
  }
  return { latest: entry, other: history.other };
}

/** Secondary problems as a plain-language list, or an empty string. */
export function secondaryProblemsText(row: RowResult): string {
  return row.secondaryProblems.map((p) => PROBLEM_TEXT[p]).join(', ');
}
