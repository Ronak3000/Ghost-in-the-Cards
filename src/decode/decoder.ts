// Decoder: the single entry point from pixels to a DecodedCard (Requirements 5.12 to 5.18, 7.3, 4.8).
// Pure: no input-source parameter, no module state, no mutation of its arguments.

import { rescaleMapping, toWorking } from '../image/scale';
import type {
  AlignmentInputs,
  CardToWorkingMapping,
  DecodedCard,
  PreparedImage,
  Program,
  WorkingPoint,
  Quad,
} from '../types';
import { computeMapping } from './aligner';
import { classifyChoices } from './classifier';
import { validateRows } from './rowValidation';

/**
 * Decodes a prepared photograph with the four corner positions (original pixels).
 * Corners are converted to working pixels, aligned, sampled in working pixels, and the mapping is returned
 * in original pixels. A card is valid only when no row has a Primary_Problem; only then does a Program exist.
 * The Program holds the valid rows above the first blank row (empty when the first row is blank).
 * Callers must run Corner_Validation first; a rejected corner set never reaches this function.
 */
export function decode(image: PreparedImage, alignmentInputs: AlignmentInputs): DecodedCard {
  const corners = alignmentInputs.corners.map((c) => toWorking(c, image.scale)) as Quad<WorkingPoint>;
  const workingMapping: CardToWorkingMapping = computeMapping(corners);
  const details = classifyChoices(image.working, workingMapping);
  const rows = validateRows(details.map((d) => d.classification));
  const mapping = rescaleMapping(workingMapping, image.scale);

  if (rows.some((r) => r.primaryProblem !== undefined)) {
    return { rows, mapping, status: 'invalid' };
  }

  const instructions: Program['instructions'] = [];
  for (const row of rows) {
    if (row.state !== 'valid' || row.instruction === undefined) break; // first blank row ends the Program
    instructions.push({ instruction: row.instruction, sourceRow: row.rowIndex + 1 });
  }
  return { rows, mapping, status: 'valid', program: { instructions } };
}
