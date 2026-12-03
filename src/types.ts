// Shared domain types. Pixel spaces and coordinate systems are branded so mixing them fails to compile.

export type Brand<T, Space extends string> = T & { readonly __space: Space };
export type Point<S extends string> = Brand<{ x: number; y: number }, S>;
export type Rect<S extends string> = Brand<{ x: number; y: number; width: number; height: number }, S>;
export type Size<S extends string> = Brand<{ width: number; height: number }, S>;

export type OriginalPoint = Point<'original'>;
export type OriginalRect = Rect<'original'>;
export type OriginalSize = Size<'original'>;
export type WorkingPoint = Point<'working'>;
export type WorkingRect = Rect<'working'>;
export type WorkingSize = Size<'working'>;
export type CardPoint = Point<'card'>;
export type CardRect = Rect<'card'>;
export type WorksheetPoint = Point<'worksheet_mm'>;
export type WorksheetRect = Rect<'worksheet_mm'>;

/** Working pixels per original pixel on each axis, each in (0, 1]. Derived from the actual sizes. */
export type ScaleFactor = Brand<{ scaleX: number; scaleY: number }, 'ScaleFactor'>;

// Constructors: the only place brands are applied to plain numbers.
export const originalPoint = (x: number, y: number): OriginalPoint => ({ x, y }) as OriginalPoint;
export const originalSize = (width: number, height: number): OriginalSize => ({ width, height }) as OriginalSize;
export const cardPoint = (x: number, y: number): CardPoint => ({ x, y }) as CardPoint;
export const cardRect = (x: number, y: number, width: number, height: number): CardRect =>
  ({ x, y, width, height }) as CardRect;
export const worksheetPoint = (x: number, y: number): WorksheetPoint => ({ x, y }) as WorksheetPoint;
export const worksheetRect = (x: number, y: number, width: number, height: number): WorksheetRect =>
  ({ x, y, width, height }) as WorksheetRect;

/** RGBA pixel buffer (row-major, 4 bytes per pixel) of the downscaled Working_Image. */
export interface WorkingPixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** The result of preparing a photograph for decoding. The original photo itself is never modified. */
export interface PreparedImage {
  original: OriginalSize;
  working: WorkingPixels;
  scale: ScaleFactor;
}

export type Quad<P> = [P, P, P, P]; // labeled order: top-left, top-right, bottom-right, bottom-left

export interface CardMapping<S extends 'original' | 'working'> {
  toImage(p: CardPoint): Point<S>;
  toCard(p: Point<S>): CardPoint;
}
export type CardToPhotoMapping = CardMapping<'original'>;
export type CardToWorkingMapping = CardMapping<'working'>;

export type Instruction = 'Forward' | 'Turn_Left' | 'Turn_Right' | 'Repeat_Previous';
export type Heading = 'north' | 'east' | 'south' | 'west';
export type ChoiceClassification = 'marked' | 'blank' | 'uncertain';
export type CardReadingProblem = 'uncertain_mark' | 'multiple_marks' | 'marked_after_blank' | 'repeat_without_action';
export type RowState = 'valid' | 'blank' | CardReadingProblem;

export interface ChoiceResult {
  rowIndex: number; // 0-based
  choiceIndex: 0 | 1 | 2 | 3;
  instruction: Instruction;
  classification: ChoiceClassification;
  region: CardRect; // Card_Coordinates, from Card_Layout
}

export interface RowResult {
  rowIndex: number;
  state: RowState;
  instruction?: Instruction; // present only when state === 'valid'
  primaryProblem?: CardReadingProblem;
  secondaryProblems: CardReadingProblem[]; // Problem_Precedence order, excludes primaryProblem
  explanation?: string; // plain language, present when primaryProblem is set
  choices: [ChoiceResult, ChoiceResult, ChoiceResult, ChoiceResult];
}

/** The mapping-independent part of a decoded card, comparable across photographs of the same card. */
export interface RowContent {
  rows: [RowResult, RowResult, RowResult, RowResult, RowResult, RowResult];
}

export interface Program {
  instructions: { instruction: Instruction; sourceRow: number }[]; // sourceRow is 1-based
}

export interface DecodedCardBase extends RowContent {
  mapping: CardToPhotoMapping;
}

// `program` exists only for a valid card. For an invalid card it is absent, never partial.
export type DecodedCard =
  | (DecodedCardBase & { status: 'valid'; program: Program })
  | (DecodedCardBase & { status: 'invalid'; program?: undefined });

export interface AlignmentInputs {
  corners: Quad<OriginalPoint>; // outer corner of each Corner_Marker; order: TL, TR, BR, BL
}

export interface GroundTruthPosition {
  point: OriginalPoint;
  label: string;
}
