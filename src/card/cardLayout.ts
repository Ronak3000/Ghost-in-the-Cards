// Card_Layout: the single source of truth for every region position on the card and worksheet.
// Regions inside the Scan_Area are CardRects (Card_Coordinates: fraction of the Scan_Area side, y down).
// Elements below the Scan_Area are WorksheetRects (millimetres, origin at the top-left of the 190 x 260 mm page).

import {
  cardPoint,
  cardRect,
  worksheetPoint,
  worksheetRect,
  type CardPoint,
  type CardRect,
  type Instruction,
  type WorksheetPoint,
  type WorksheetRect,
} from '../types';

export type CornerName = 'top_left' | 'top_right' | 'bottom_right' | 'bottom_left';
export type EdgeName = 'top' | 'right' | 'bottom' | 'left';
export type RowIndex = 0 | 1 | 2 | 3 | 4 | 5;
export type ChoiceIndex = 0 | 1 | 2 | 3;

/** Fixed Choice order within every row. */
export const CHOICE_ORDER: readonly Instruction[] = ['Forward', 'Turn_Left', 'Turn_Right', 'Repeat_Previous'];

export const PAGE_WIDTH_MM = 190;
export const PAGE_HEIGHT_MM = 260;
export const SCAN_AREA_SIDE_MM = 170;
export const SCAN_AREA_ORIGIN_MM = 10;
export const MARKER_SIZE_MM = 8;

const S = SCAN_AREA_SIDE_MM;

// Millimetre helpers (mm measured from the Scan_Area's top-left corner) converted to Card_Coordinates.
const mmRect = (x: number, y: number, w: number, h: number): CardRect => cardRect(x / S, y / S, w / S, h / S);

// Vertical plan inside the Scan_Area (mm). Sampling regions occupy x 3..8 / 162..167 and y 3..8 / 162..167,
// the bar occupies x 63..107, y 1..10. Everything else keeps >= 4 mm from them.
const CONTENT_LEFT = 12;
const CONTENT_RIGHT = 158; // 4 mm clear of the right sampling region (starts at 162)
const CONTENT_WIDTH = CONTENT_RIGHT - CONTENT_LEFT; // 146
const HEADER = { y: 12, h: 14 };
const EXAMPLE = { y: 30, h: 20 };
const ROWS_TOP = 54;
const ROW_HEIGHT = 16;
const ROW_PITCH = 17;
const CHOICE_LEFT = 36; // x 12..34 of each row holds the row number label (text)
const CHOICE_WIDTH = 28;
const CHOICE_GAP = 3;
const CHOICE_INSET_Y = 2;

const CORNER_ORIGINS_MM: Record<CornerName, [number, number]> = {
  top_left: [0, 0],
  top_right: [S - MARKER_SIZE_MM, 0],
  bottom_right: [S - MARKER_SIZE_MM, S - MARKER_SIZE_MM],
  bottom_left: [0, S - MARKER_SIZE_MM],
};

const ALIGNMENT_POINTS: Record<CornerName, [number, number]> = {
  top_left: [0, 0],
  top_right: [1, 0],
  bottom_right: [1, 1],
  bottom_left: [0, 1],
};

// Sampling regions: 40 mm along the edge, 5 mm deep, centred on the edge midpoint, inset 3 mm.
const SAMPLING_MM: Record<EdgeName, [number, number, number, number]> = {
  top: [65, 3, 40, 5],
  right: [162, 65, 5, 40],
  bottom: [65, 162, 40, 5],
  left: [3, 65, 5, 40],
};

// Paper next to each sampling region, for the local paper level of the Top_Indicator check: two strips at the same
// depth (3..8 mm in from the edge), 14..57 mm and 113..156 mm along the edge. They lie between the corner markers
// (0..8, 162..170) and the bar zone (63..107), so they are unprinted on every edge, whichever edge carries the bar.
const PAPER_ALONG_MM: readonly (readonly [number, number])[] = [
  [14, 43],
  [113, 43],
];
const SAMPLING_DEPTH_MM = { from: 3, depth: 5 };

export interface CardLayout {
  readonly rows: 6;
  readonly choicesPerRow: 4;
  readonly pageSizeMm: { readonly width: 190; readonly height: 260 };
  readonly scanAreaSideMm: 170;
  readonly markerSizeMm: 8;

  cardToWorksheet(p: CardPoint): WorksheetPoint;
  worksheetToCard(p: WorksheetPoint): CardPoint;

  rowRegion(rowIndex: RowIndex): CardRect;
  choiceRegion(rowIndex: number, choiceIndex: ChoiceIndex): CardRect;
  cornerMarkerRegion(corner: CornerName): CardRect;
  alignmentPoint(corner: CornerName): CardPoint;
  topIndicatorBar(): CardRect;
  topIndicatorSamplingRegion(edge: EdgeName): CardRect;
  /** Unprinted paper beside the sampling region of `edge` (two strips), for the local paper level. */
  topIndicatorPaperRegions(edge: EdgeName): readonly [CardRect, CardRect];
  workedExampleRegion(): CardRect;
  headerRegion(): CardRect;

  scanArea(): WorksheetRect;
  printedMazeRegion(): WorksheetRect;
  ghostStartInfoRegion(): WorksheetRect;
  predictRunFixRegion(): WorksheetRect;
}

function checkRow(rowIndex: number): void {
  if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex > 5) {
    throw new RangeError(`rowIndex must be an integer 0..5, got ${rowIndex}`);
  }
}

export const CARD_LAYOUT: CardLayout = {
  rows: 6,
  choicesPerRow: 4,
  pageSizeMm: { width: PAGE_WIDTH_MM, height: PAGE_HEIGHT_MM },
  scanAreaSideMm: 170,
  markerSizeMm: 8,

  cardToWorksheet: (p) => worksheetPoint(SCAN_AREA_ORIGIN_MM + S * p.x, SCAN_AREA_ORIGIN_MM + S * p.y),
  worksheetToCard: (p) => cardPoint((p.x - SCAN_AREA_ORIGIN_MM) / S, (p.y - SCAN_AREA_ORIGIN_MM) / S),

  rowRegion(rowIndex) {
    checkRow(rowIndex);
    return mmRect(CONTENT_LEFT, ROWS_TOP + rowIndex * ROW_PITCH, CONTENT_WIDTH, ROW_HEIGHT);
  },
  choiceRegion(rowIndex, choiceIndex) {
    checkRow(rowIndex);
    return mmRect(
      CHOICE_LEFT + choiceIndex * (CHOICE_WIDTH + CHOICE_GAP),
      ROWS_TOP + rowIndex * ROW_PITCH + CHOICE_INSET_Y,
      CHOICE_WIDTH,
      ROW_HEIGHT - 2 * CHOICE_INSET_Y,
    );
  },
  cornerMarkerRegion(corner) {
    const [x, y] = CORNER_ORIGINS_MM[corner];
    return mmRect(x, y, MARKER_SIZE_MM, MARKER_SIZE_MM);
  },
  alignmentPoint(corner) {
    const [u, v] = ALIGNMENT_POINTS[corner];
    return cardPoint(u, v);
  },
  topIndicatorBar: () => mmRect(63, 1, 44, 9),
  topIndicatorSamplingRegion(edge) {
    const [x, y, w, h] = SAMPLING_MM[edge];
    return mmRect(x, y, w, h);
  },
  topIndicatorPaperRegions(edge) {
    const { from, depth } = SAMPLING_DEPTH_MM;
    const strip = ([start, length]: readonly [number, number]): CardRect => {
      switch (edge) {
        case 'top':
          return mmRect(start, from, length, depth);
        case 'bottom':
          return mmRect(start, S - from - depth, length, depth);
        case 'left':
          return mmRect(from, start, depth, length);
        case 'right':
          return mmRect(S - from - depth, start, depth, length);
      }
    };
    return [strip(PAPER_ALONG_MM[0]!), strip(PAPER_ALONG_MM[1]!)];
  },
  workedExampleRegion: () => mmRect(CONTENT_LEFT, EXAMPLE.y, CONTENT_WIDTH, EXAMPLE.h),
  headerRegion: () => mmRect(CONTENT_LEFT, HEADER.y, CONTENT_WIDTH, HEADER.h),

  scanArea: () => worksheetRect(SCAN_AREA_ORIGIN_MM, SCAN_AREA_ORIGIN_MM, S, S),
  printedMazeRegion: () => worksheetRect(10, 186, 90, 68),
  ghostStartInfoRegion: () => worksheetRect(106, 186, 74, 24),
  predictRunFixRegion: () => worksheetRect(106, 214, 74, 40),
};
