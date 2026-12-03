// Choice classification: marked | blank | uncertain for each of the 24 Choice regions.
// Every pixel read (the dark-fraction sample and the paper-luminance estimate) lies inside the region defined by
// CARD_LAYOUT.choiceRegion, so changes outside all Choice regions cannot change a classification (Requirement 5.1).
//
// Two measures of the sampled (inset) area, both relative to the local paper level of the region:
// - the dark fraction: share of pixels below PENCIL_DARK_RATIO of paper. Marked needs most of the area dark, so a
//   firm mark across only part of the box is uncertain (Requirement 5.19).
// - the luminance ratio: mean luminance over paper. Light shading below the per-pixel rule still lowers the mean;
//   an area clearly darker than paper is never blank (Requirement 5.19).
// Values are chosen from generated images only; see BUILD_NOTES.md, task 10.16.

import { CARD_LAYOUT, CHOICE_ORDER, SCAN_AREA_SIDE_MM, type ChoiceIndex } from '../card/cardLayout';
import { DARK_RATIO, estimatePaperLuminance, sampleQuad } from '../image/sampling';
import {
  cardRect,
  type CardRect,
  type CardToWorkingMapping,
  type ChoiceClassification,
  type ChoiceResult,
  type Quad,
  type WorkingPixels,
  type WorkingPoint,
} from '../types';

export interface ClassificationThresholds {
  /** dark fraction >= this => marked */
  markedMinDarkFraction: number;
  /**
   * dark fraction <= this => blank, when the luminance ratio is also at least `blankMinLuminanceRatio`.
   * Everything else below the marked threshold is uncertain.
   */
  blankMaxDarkFraction: number;
  /** mean luminance / paper luminance below this => at least uncertain, never blank. */
  blankMinLuminanceRatio: number;
}

/**
 * Chosen on generated variants of the bundled cards (task 10.16, margins in BUILD_NOTES.md), not tuned on real
 * photographs. The marked threshold was 0.35 (task 8.1); a firm scribble across 40 percent of the Choice width
 * reached 0.45 and read marked.
 */
export const DEFAULT_THRESHOLDS: ClassificationThresholds = {
  markedMinDarkFraction: 0.65,
  blankMaxDarkFraction: 0.08,
  blankMinLuminanceRatio: 0.88,
};

/**
 * Pencil darkness ratio: a pixel counts as dark when its luma is below this fraction of local paper luma.
 * Looser than the shared DARK_RATIO (0.55) because graphite on paper is typically 0.4 to 0.7 of paper luma.
 */
export const PENCIL_DARK_RATIO = 0.75;

/** Inset of the sampled quad on every side, in millimetres of the Scan_Area. */
export const SAMPLE_INSET_MM = 1.5;
/** The same inset as a fraction of the Scan_Area side (Card_Coordinates). */
export const SAMPLE_INSET = SAMPLE_INSET_MM / SCAN_AREA_SIDE_MM;

/** A region whose inset quad holds fewer pixel centers than this cannot be read and is reported uncertain. */
export const MIN_SAMPLED_PIXELS = 12;

export interface ClassifierOptions {
  thresholds?: ClassificationThresholds;
  /** Overrides PENCIL_DARK_RATIO. */
  darkRatio?: number;
}

export interface ChoiceClassificationDetail extends ChoiceResult {
  darkFraction: number;
  /** Mean luminance of the sampled area over the paper luminance. */
  luminanceRatio: number;
  sampledPixels: number;
  paperLuminance: number;
}

/**
 * Classifies one sampled area from its dark fraction and its mean-luminance ratio (1 when omitted: paper-bright).
 * Marked needs the marked dark fraction; blank needs both a small dark fraction and a paper-bright mean.
 */
export function classifyFraction(
  fraction: number,
  thresholds: ClassificationThresholds = DEFAULT_THRESHOLDS,
  luminanceRatio = 1,
): ChoiceClassification {
  if (fraction >= thresholds.markedMinDarkFraction) return 'marked';
  if (fraction <= thresholds.blankMaxDarkFraction && luminanceRatio >= thresholds.blankMinLuminanceRatio) return 'blank';
  return 'uncertain';
}

function insetRect(r: CardRect, d: number): CardRect {
  return cardRect(r.x + d, r.y + d, r.width - 2 * d, r.height - 2 * d);
}

function quadOf(r: CardRect, mapping: CardToWorkingMapping): Quad<WorkingPoint> {
  const p = (x: number, y: number) => mapping.toImage({ x, y } as Parameters<CardToWorkingMapping['toImage']>[0]);
  return [p(r.x, r.y), p(r.x + r.width, r.y), p(r.x + r.width, r.y + r.height), p(r.x, r.y + r.height)];
}

/**
 * Local paper luminance from the border band of the region (the part outside the sampled inset quad, still inside
 * the region): four strips, each summarized by the 90th percentile, then the maximum is taken. The percentile
 * ignores the printed outline; the maximum survives pencil that runs over up to three of the four strips.
 */
function paperLuminanceFromBand(image: WorkingPixels, region: CardRect, mapping: CardToWorkingMapping): number {
  const d = SAMPLE_INSET;
  const strips = [
    cardRect(region.x, region.y, region.width, d),
    cardRect(region.x, region.y + region.height - d, region.width, d),
    cardRect(region.x, region.y + d, d, region.height - 2 * d),
    cardRect(region.x + region.width - d, region.y + d, d, region.height - 2 * d),
  ];
  let best = -1;
  for (const s of strips) {
    best = Math.max(best, estimatePaperLuminance(image, quadOf(s, mapping)));
  }
  return best;
}

export function classifyChoice(
  image: WorkingPixels,
  mapping: CardToWorkingMapping,
  rowIndex: number,
  choiceIndex: ChoiceIndex,
  options: ClassifierOptions = {},
): ChoiceClassificationDetail {
  const thresholds = options.thresholds ?? DEFAULT_THRESHOLDS;
  const ratio = options.darkRatio ?? PENCIL_DARK_RATIO;
  const region = CARD_LAYOUT.choiceRegion(rowIndex, choiceIndex);
  const paper = paperLuminanceFromBand(image, region, mapping);
  // sampling.ts fixes the rule `luma < DARK_RATIO * paper`. Scaling the paper value by ratio / DARK_RATIO makes
  // that same rule mean `luma < ratio * paper` without changing sampling.ts.
  const sample = sampleQuad(image, quadOf(insetRect(region, SAMPLE_INSET), mapping), {
    paperLuminance: (paper * ratio) / DARK_RATIO,
  });
  const luminanceRatio = paper > 0 ? sample.meanLuminance / paper : 0;
  const classification: ChoiceClassification =
    sample.total < MIN_SAMPLED_PIXELS ? 'uncertain' : classifyFraction(sample.fraction, thresholds, luminanceRatio);
  return {
    rowIndex,
    choiceIndex,
    instruction: CHOICE_ORDER[choiceIndex]!,
    classification,
    region,
    darkFraction: sample.fraction,
    luminanceRatio,
    sampledPixels: sample.total,
    paperLuminance: paper,
  };
}

/** Classifies all 24 Choice regions, row-major (row 0 choice 0 first). */
export function classifyChoices(
  image: WorkingPixels,
  mapping: CardToWorkingMapping,
  options: ClassifierOptions = {},
): ChoiceClassificationDetail[] {
  const out: ChoiceClassificationDetail[] = [];
  for (let row = 0; row < CARD_LAYOUT.rows; row++) {
    for (let c = 0; c < CARD_LAYOUT.choicesPerRow; c++) {
      out.push(classifyChoice(image, mapping, row, c as ChoiceIndex, options));
    }
  }
  return out;
}
