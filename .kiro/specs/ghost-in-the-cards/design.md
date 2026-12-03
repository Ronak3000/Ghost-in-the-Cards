# Design Document

## Overview

Ghost in the Cards reads a photographed, hand-shaded punch card and executes it as a program in a small haunted maze, then links every executed step back to the physical pencil mark that produced it. The design has two halves that must stay strictly decoupled: a **vision pipeline** (Card_Layout → Aligner → Decoder → Highlighter) that turns pixels into a `Decoded_Card`, and a **program pipeline** (Interpreter → Execution_Trace) that turns a `Program` into ghost motion. The UI is a thin, trace-driven renderer over both.

The riskiest part of the project is reading a real photograph correctly, which is why Milestone 1 builds the Decoder and Corner_Tap_Fallback first, with manual alignment only, before any automatic detection, webcam capture, or interface polish exists. Everything after Milestone 1 reuses the same `decode()` function; Milestone 4 only adds an automatic corner finder that produces the same `Alignment_Inputs` shape that manual tapping already produces.

Stack: React 18 + TypeScript, Vite for build/dev, the browser Canvas 2D API for all image sampling and drawing, Vitest for unit/property tests. No backend, no account, no API key. Production build is static files deployed to Vercel. All image processing — decode, align, highlight — runs in the browser on the main thread (or a Web Worker, see Architecture) and never leaves the device; no network request ever carries image data.

### Goals

- One `Card_Layout` module is the sole source of truth for every region position; the printer, decoder, and highlighter all read from it and never redefine a region elsewhere.
- One `decode(image, alignmentInputs)` function services photo upload, bundled sample images, and (Milestone 4) webcam frames. There is no input-source-specific branching inside decoding or classification.
- One `Maze` data structure drives the Interpreter, the on-screen renderer, and the worksheet's printed maze.
- The Interpreter is a pure function of `(Program, Maze)` and knows nothing about images, photographs, or the Decoder. The UI never recomputes ghost behavior; it only replays the `Execution_Trace`.
- Corner_Validation (four geometry checks, then the Top_Indicator check) runs before the Aligner or Decoder ever sees the image, with fixed, testable thresholds.
- Worksheet coordinates, Card_Coordinates, original pixels, and working pixels are four distinct branded types. A `Program` exists only on a valid card.
- Ground-truth alignment accuracy (geometry) and decode equality (card content) are tested separately, because two photographs of the same physical card can have identical `Row_Content` and different alignment mappings (Requirement 7.8, 11.6, 18.5, 18.8).

## Architecture

### High-level module graph

```mermaid
flowchart TB
    subgraph Vision Pipeline
        CL[Card_Layout]
        AL[Aligner]
        CV[Corner_Validation]
        DEC[Decoder: decode image, alignmentInputs]
        HL[Highlighter]
    end

    subgraph Program Pipeline
        MZ[Maze]
        INT[Interpreter]
        ET[Execution_Trace]
    end

    subgraph Input Sources
        UP[Photo Upload]
        SM[Sample Images / Demo_Card_Pair]
        WC[Webcam Snapshot - M4]
    end

    subgraph UI
        PR[Card_Printer / Worksheet]
        DS[Diagnostic_Screen]
        DV[Desk_View]
        DBG[Debugger]
        CTF[Corner_Tap_Fallback UI]
    end

    UP --> CTF
    SM --> CTF
    WC --> CTF
    CTF --> CV
    CV -- pass --> AL
    CV -- fail --> UI_ERR[Corner_Rejection message]
    AL --> DEC
    CL --> AL
    CL --> CV
    CL --> DEC
    CL --> PR
    CL --> HL
    DEC --> HL
    DEC --> DS
    DEC -- status valid --> PROG[Program]
    PROG --> INT
    MZ --> INT
    MZ --> PR
    INT --> ET
    ET --> DV
    ET --> DBG
    ET --> HL
    HL --> DS
    HL --> DV
```

### Why the Decoder is one function

Requirement 7.3 and 21.5 require exactly one decoding path. `decode(image: PreparedImage, alignmentInputs: AlignmentInputs): DecodedCard` is the single entry point regardless of whether the pixels came from a `<input type=file>` read, a bundled sample fetched as a static asset, or a webcam `captureFrame()`. All three input sources converge on producing the same two arguments — a `PreparedImage` (original size, Working_Image pixels, `ScaleFactor`) and four corner points in original photograph pixels — before calling `decode`. No `InputSource` enum is threaded into the Decoder or any function it calls; the type does not exist below the input-acquisition layer.

### Why the Maze is one data structure

Requirement 10.4 and 10.9 require the Interpreter, the on-screen renderer, and the Card_Printer to derive their view of the maze from one object (`MAZE: Maze`). The renderer and the worksheet printer both call a shared `describeMaze(maze: Maze): MazeTileDescription[][]` helper that enumerates tiles as `floor | wall | exit`, plus `maze.start` and `maze.startHeading`, so there is no second hand-authored copy of tile layout for printing.

### Processing location: main thread vs. worker

Image decode work (corner geometry math, pixel sampling for 24 regions plus four indicator regions, homography warp for the rectified preview) is CPU-bound but small (a few hundred sample points, one 8×8 solve). It runs synchronously on the main thread behind a loading state; a Web Worker is not required for Milestone 1–3 image sizes (phone photos are resized to a Working_Image with a longest side of at most 1600 px before sampling, see "Image scale"). This keeps the architecture simple and avoids postMessage serialization of `ImageData`. If profiling during Milestone 4 (webcam, live frames) shows jank, decode can move to a worker without changing the `decode()` signature, since it is already a pure function of its image and alignment inputs.

### Deployment

`vite build` produces static assets in `dist/`. Vercel serves them with no server functions, environment variables, or edge middleware. The Demo_Card_Pair images and Card font/graphics are bundled as static assets imported through Vite so they are content-hashed and cached like any other build output.

## Components and Interfaces

### Coordinate systems

Two coordinate systems exist. Each has its own TypeScript types, and no function accepts both.

| | Worksheet coordinates | Scan-area coordinates (Card_Coordinates) |
|---|---|---|
| Covers | The whole printed page content: the Card, printed maze, Ghost start information, Predict_Run_Fix exercise | The Scan_Area only: the square bounded by the outer edges of the four Corner_Markers (Requirement 1.11) |
| Unit | Millimetres on a logical page | Dimensionless: fraction of the Scan_Area side (0 to 1 on both axes) |
| Origin | Top-left of the logical content box | Outer top-left corner of the top-left Corner_Marker, which is the top-left corner of the Scan_Area |
| Axes | x right, y down | u (x) right, v (y) down, in the printed (unrotated) orientation of the Card |
| Extent | 190 mm × 260 mm | [0,1] × [0,1] |
| Types | `WorksheetPoint`, `WorksheetRect` | `CardPoint`, `CardRect` |
| Used by | Card_Printer for every element outside the Scan_Area, and for placing the Card on the page | Decoder, Aligner, Highlighter, Corner_Validation, `DecodedCard` regions |

The logical page is 190 mm × 260 mm. It fits inside the printable area of both A4 (210 × 297 mm, at least 10 mm margin per side) and US Letter (215.9 × 279.4 mm, at least 9.7 mm margin per side). The Card_Printer scales it uniformly and never above 1:1 (Requirement 1.8, 17.2).

**Scan_Area placement and the transform.** The Scan_Area is a 170 mm × 170 mm square whose top-left corner is at Worksheet (10, 10), so it spans Worksheet [10, 180] × [10, 180]. The transform between the two systems is a pure scale and translation (no rotation, no perspective):

```
X = 10 + 170·u        Y = 10 + 170·v          // cardToWorksheet
u = (X − 10) / 170    v = (Y − 10) / 170      // worksheetToCard
```

Only the Card_Printer uses this transform. Everything that touches a photograph uses Card_Coordinates only. Worksheet-only elements (printed maze, start information, exercise) sit at Worksheet y ≥ 186 mm, outside the Scan_Area, and are specified in Worksheet millimetres.

The Scan_Area is square on purpose. A clockwise tap sequence that starts at the wrong corner makes the Provisional_Mapping a 90°, 180°, or 270° rotation of the Card onto the tapped quad. Because the Card is square, the Top_Indicator sampling regions keep the same physical size and position relative to each edge under any such rotation, so one set of thresholds works for all four starts.

**Alignment points (exact).** Each Corner_Marker is a solid black 8 mm × 8 mm square placed flush in a corner of the Scan_Area. The alignment point of a marker is its **outer corner**: the corner of the marker square that coincides with the corner of the Scan_Area, which is the corner farthest from the Card's center. The marker's center is never used.

| Corner_Marker | Alignment point (CardPoint) | Worksheet (mm) | Tap target the user is told |
|---|---|---|---|
| top-left | (0, 0) | (10, 10) | "Tap the outermost corner of the black square at the top-left of the card, where its two outer edges meet." |
| top-right | (1, 0) | (180, 10) | Same wording, top-right |
| bottom-right | (1, 1) | (180, 180) | Same wording, bottom-right |
| bottom-left | (0, 1) | (10, 180) | Same wording, bottom-left |

Consistency rules that follow from this choice:

- The Corner_Tap_Fallback records the tap as-is, as an `OriginalPoint`, with no snapping and no offset toward the marker center. The tapped point is the Alignment_Input for that corner.
- DLT maps exactly the unit-square corners `(0,0),(1,0),(1,1),(0,1)` to the four tapped points, so the alignment points and the unit-square corners are the same points by construction.
- `GroundTruthPosition` labels `corner-TL`, `corner-TR`, `corner-BR`, `corner-BL` denote the outer corner of the marker square in the photograph. The Highlighter draws each corner at the tapped (or detected) point.
- The Milestone 4 automatic detector must output the same point (the outer corner), computed by fitting the detected square and taking its outer corner, never the centroid.

**Top_Indicator sampling regions (Requirement 4.19).** The printed Top_Indicator is a solid black bar centered on the midpoint of the top edge of the Scan_Area. Each of the four edges has one sampling region, 40 mm along the edge and 5 mm deep, centered on the edge midpoint and inset 3 mm from the edge. In Card_Coordinates (S = 170 mm):

| Edge (card) | CardRect `{ x, y, width, height }` |
|---|---|
| top | `{ 65/S, 3/S, 40/S, 5/S }` |
| right | `{ 162/S, 65/S, 5/S, 40/S }` |
| bottom | `{ 65/S, 162/S, 40/S, 5/S }` |
| left | `{ 3/S, 65/S, 5/S, 40/S }` |

The printed bar is 44 mm × 9 mm (`{ 63/S, 1/S, 44/S, 9/S }`), so it covers the whole top sampling region with 2 mm of slack on every side. The bar does not touch a Corner_Marker (it spans 63 to 107 mm along the edge, markers span 0 to 8 and 162 to 170). The three other edge bands are printed blank, and every row, Choice, and worked-example region keeps at least 4 mm clear of all four sampling regions and of the bar.

**Edge numbering during tapping.** The tapped corners are `p0..p3` in the order top-left, top-right, bottom-right, bottom-left. Tapped edge `k` is the edge from `p_k` to `p_(k+1 mod 4)`: edge 0 is the tapped top, 1 the tapped right, 2 the tapped bottom, 3 the tapped left. The Provisional_Mapping maps the Card's `top`, `right`, `bottom`, and `left` sampling regions onto tapped edges 0, 1, 2, and 3.

### Image scale: original vs working pixels

The Decoder may work on a downscaled Working_Image. All conversion goes through one explicit `ScaleFactor`, and the TypeScript types make it a compile error to mix pixel spaces.

```ts
type Brand<T, Space extends string> = T & { readonly __space: Space };
type Point<S extends string> = Brand<{ x: number; y: number }, S>;
type Rect<S extends string>  = Brand<{ x: number; y: number; width: number; height: number }, S>;
type Size<S extends string>  = Brand<{ width: number; height: number }, S>;

type OriginalPoint = Point<'original'>;   type OriginalRect = Rect<'original'>;   type OriginalSize = Size<'original'>;
type WorkingPoint  = Point<'working'>;    type WorkingRect  = Rect<'working'>;    type WorkingSize  = Size<'working'>;
type CardPoint     = Point<'card'>;       type CardRect     = Rect<'card'>;
type WorksheetPoint = Point<'worksheet_mm'>; type WorksheetRect = Rect<'worksheet_mm'>;

// Per-axis pair: working pixels per original pixel on each axis, each in (0, 1].
// Derived from the ACTUAL working and original sizes, never from a nominal single factor.
type ScaleFactor = Brand<{ scaleX: number; scaleY: number }, 'ScaleFactor'>;
const MAX_WORKING_DIMENSION = 1600;               // longest side of the Working_Image, in pixels

// src/image/scale.ts: the only module that converts between original and working pixels
function workingSizeFor(original: OriginalSize): WorkingSize;           // nominal = min(1, MAX_WORKING_DIMENSION / max(w, h)); round(w·nominal), round(h·nominal)
function computeScaleFactor(original: OriginalSize, working: WorkingSize): ScaleFactor; // scaleX = working.width / original.width, scaleY = working.height / original.height
function toWorking(p: OriginalPoint, s: ScaleFactor): WorkingPoint;     // also overloads for Rect and Size
function toOriginal(p: WorkingPoint, s: ScaleFactor): OriginalPoint;    // also overloads for Rect and Size

interface PreparedImage {
  original: OriginalSize;     // size of the untouched original photograph
  working: WorkingPixels;     // the pixels the Decoder samples (the original pixels when scale === 1)
  scale: ScaleFactor;
}
function prepareImage(source: ImageBitmap | HTMLImageElement): PreparedImage; // input-acquisition layer, same for every Input_Source
```

Rules:

- **Which types hold which pixels.** `OriginalPoint` is used by `AlignmentInputs`, `GroundTruthPosition`, the `CardToPhotoMapping` exposed in `DecodedCard`, the Highlighter, the Diagnostic_Screen, and the Desk_View. `WorkingPoint` exists only inside `decode()` and inside the Corner_Validation indicator sampling. Neither the Highlighter nor any UI component can receive a `WorkingPoint`.
- **Where conversion happens.** In exactly three places: (1) `prepareImage` computes `ScaleFactor` once and resamples the original into the Working_Image; the original is kept for display and drawing. (2) `decode()` converts the four tapped corners with `toWorking`, calls the Aligner on working corners, samples in working pixels, then converts the resulting mapping back with `rescaleMapping` (see Aligner) before returning `DecodedCard.mapping`. (3) The Corner_Validation Top_Indicator check builds the Provisional_Mapping from original corners and converts each sampled quad with `toWorking` before sampling. No other module imports the conversion helpers.
- **Convention.** Coordinates are continuous. Pixel (i, j) covers [i, i+1) × [j, j+1), and the origin is the top-left corner of the top-left pixel, so conversion is a pure multiplication or division by `scaleX` (x) and `scaleY` (y) with no half-pixel offset. The resample stretches corner to corner. `scaleX = w'/w` and `scaleY = h'/h` come from the actual rounded working size, so the corner-to-corner stretch matches the conversion exactly and rounding adds no position error. `toOriginal(toWorking(p, s), s)` returns `p` within floating-point error, and tests assert the round trip stays within 0.5 original pixel.
- **No upscaling.** `s ≤ 1`. A photo whose longest side is at most 1600 px has `s = 1`, and the Working_Image holds the original pixels.
- **Display.** Overlays are drawn on a canvas at the original photograph's full resolution (Requirement 2.5). CSS scaling for layout does not affect coordinates.

### Card_Layout (`src/card/cardLayout.ts`)

A single exported constant plus pure accessors. Regions inside the Scan_Area are `CardRect`s in Card_Coordinates. Elements outside the Scan_Area are `WorksheetRect`s in Worksheet millimetres. The units are defined in "Coordinate systems" above.

```ts
type CornerName = 'top_left' | 'top_right' | 'bottom_right' | 'bottom_left';
type EdgeName = 'top' | 'right' | 'bottom' | 'left';

interface CardLayout {
  readonly rows: 6;
  readonly choicesPerRow: 4; // Forward, Turn_Left, Turn_Right, Repeat_Previous, in this fixed order
  readonly pageSizeMm: { width: 190; height: 260 };   // Worksheet coordinate extent
  readonly scanAreaSideMm: 170;
  readonly markerSizeMm: 8;

  // Transform between the two systems (pure scale + translate)
  cardToWorksheet(p: CardPoint): WorksheetPoint;
  worksheetToCard(p: WorksheetPoint): CardPoint;

  // Scan-area regions (Card_Coordinates)
  rowRegion(rowIndex: 0 | 1 | 2 | 3 | 4 | 5): CardRect;
  choiceRegion(rowIndex: number, choiceIndex: 0 | 1 | 2 | 3): CardRect;
  cornerMarkerRegion(corner: CornerName): CardRect;       // the 8 mm square, flush in its corner
  alignmentPoint(corner: CornerName): CardPoint;          // outer corner of that square: (0,0), (1,0), (1,1), (0,1)
  topIndicatorBar(): CardRect;                            // printed bar, top edge
  topIndicatorSamplingRegion(edge: EdgeName): CardRect;   // one per edge, used by Corner_Validation (Requirement 4.19)
  workedExampleRegion(): CardRect;

  // Worksheet-only regions (Worksheet millimetres), all outside scanArea()
  scanArea(): WorksheetRect;        // bounding box of the outer edges of the 4 markers, in Worksheet mm: { x: 10, y: 10, width: 170, height: 170 }
  printedMazeRegion(): WorksheetRect;
  ghostStartInfoRegion(): WorksheetRect;
  predictRunFixRegion(): WorksheetRect;
}
```

`Card_Printer`, `Decoder`, `Corner_Validation`, and `Highlighter` import `CARD_LAYOUT` and call these accessors. No other module defines a region position (Requirement 1.9). Layout-consistency tests assert: every Choice region lies outside every Worksheet-only region (the Worksheet-only regions are outside `scanArea()`, so this also holds after `cardToWorksheet`); `scanArea()` equals the bounding box of the four `cornerMarkerRegion()` outer edges mapped to Worksheet; each `alignmentPoint(corner)` is the outer corner of its `cornerMarkerRegion(corner)`; the four `topIndicatorSamplingRegion` rects lie inside the Scan_Area, do not intersect any marker, row, or Choice region, and only the top one lies inside `topIndicatorBar()` (Requirement 1.11, 1.12, 4.19).

### Card_Printer (`src/card/CardPrinter.tsx`, `src/card/renderWorksheet.ts`)

Pure render function `renderWorksheet(ctx: CanvasRenderingContext2D | SVGElement, layout: CardLayout, maze: Maze): void`. It draws the six rows, four Corner_Markers (solid black 8 mm squares whose outer corners sit exactly on the Scan_Area corners), the Top_Indicator bar, and the worked example by passing each `CardRect` through `layout.cardToWorksheet`. It draws the printed maze (via `describeMaze(maze)`), the Ghost start label and arrow, and the `Predict_Run_Fix` three-step text into their `WorksheetRect`s, all outside `scanArea()`. The same function backs the on-screen preview and the `@media print` output; print-only CSS hides app chrome (Requirement 17.1). A geometry test renders the 190 × 260 mm page at A4 and US Letter pixel-per-inch values and asserts the whole drawing stays inside each page's printable margin (Requirement 1.8, 17.2), and asserts that the rendered marker squares' outer corners equal `cardToWorksheet(alignmentPoint(corner))`.

### Aligner (`src/decode/aligner.ts`)

```ts
type Quad<P> = [P, P, P, P]; // labeled order: top-left, top-right, bottom-right, bottom-left

interface AlignmentInputs {
  // The tapped (or, from Milestone 4, detected) OUTER CORNER of each Corner_Marker, in original photograph pixels.
  corners: Quad<OriginalPoint>;
}
interface CardMapping<S extends 'original' | 'working'> {
  toImage(p: CardPoint): Point<S>;   // Card_Coordinates -> pixels of space S
  toCard(p: Point<S>): CardPoint;    // inverse
}
type CardToPhotoMapping = CardMapping<'original'>;   // the mapping exposed in DecodedCard and used by the Highlighter
type CardToWorkingMapping = CardMapping<'working'>;  // internal to decode()

interface Aligner {
  computeMapping<S extends 'original' | 'working'>(corners: Quad<Point<S>>): CardMapping<S>;
}
// Composes a working-space mapping with 1/s so that toImage returns original pixels. Lives in src/image/scale.ts.
function rescaleMapping(m: CardToWorkingMapping, s: ScaleFactor): CardToPhotoMapping;
```

`computeMapping` fits a planar homography from the unit square `[(0,0),(1,0),(1,1),(0,1)]` (the four `alignmentPoint`s of the Card_Layout, in labeled order top-left/top-right/bottom-right/bottom-left) to the four supplied corners, using direct linear transform (DLT) solved with Gaussian elimination on the 8×8 system. It is implemented locally in `src/decode/homography.ts` with no runtime dependency (see "Homography implementation" below). `toCard` is the matrix inverse of the same 3×3 homography. Because a planar homography models rotation, perspective tilt, and translation together, this single mapping satisfies both the rotation (3.3) and perspective (3.4) invariance requirements without separate code paths. Milestones 1 to 3 always populate `AlignmentInputs.corners` from `Corner_Tap_Fallback`; Milestone 4 adds an automatic detector that produces the identical `AlignmentInputs` shape (outer marker corners), so `Aligner` and everything downstream is unchanged by Milestone 4 (Requirement 4.8).

`decode()` calls `computeMapping` on working-pixel corners and returns `rescaleMapping(workingMapping, s)` as `DecodedCard.mapping`. `rescaleMapping` composes the homography with the per-axis scale `diag(1/scaleX, 1/scaleY, 1)`, which is still a homography, so no precision is lost in the round trip beyond floating-point error (checked by Property 22).

**Homography implementation.** A hand-rolled 4-point planar homography solve is roughly 40 lines of linear algebra (build the 8×8 coefficient matrix from the 4 correspondences, Gaussian-eliminate, reshape to 3×3). This is small enough, and central enough to the project's "manual alignment" theme, to implement directly rather than pull in a dependency. It also keeps Requirement 20.2 (record any third-party alignment dependency's name/version/license) moot by having no such dependency. If profiling or edge-case numerical stability (near-degenerate quads) during Milestone 4 proves the hand-rolled solve inadequate, the fallback is a small, permissively-licensed matrix library (e.g. an MIT-licensed homography utility). If that substitution happens, the README and this design are updated with the dependency's name, version, and license per Requirement 20.2. As written, no such dependency exists.

### Corner_Validation (`src/decode/cornerValidation.ts`)

Runs strictly before `Aligner.computeMapping` and before `decode()` is ever invoked (Requirement 4.15). It is the only code that reads pixels before alignment, and it reads them only to measure darkness in the four Top_Indicator sampling regions; it never classifies a Choice.

```ts
type GeometryRejection = 'duplicate_corners' | 'nearly_collinear_corners' | 'crossed_corners' | 'out_of_order_corners';
type CornerRejectionReason = GeometryRejection | 'wrong_start_corner';

type CornerValidationResult =
  | { status: 'rejected'; reason: GeometryRejection }
  | { status: 'rejected'; reason: 'wrong_start_corner';
      startFrom: { tappedIndex: 1 | 2 | 3; point: OriginalPoint } }  // the tapped corner that should have been tapped first
  | { status: 'passed'; topIndicator: 'confirmed' | 'indeterminate' };  // 'indeterminate' => UI shows the non-blocking notice

function validateCorners(corners: Quad<OriginalPoint>, image: PreparedImage): CornerValidationResult;
```

Checks run in this fixed order and the function returns the **first** failing reason (Requirement 4.14). Checks 1 to 4 are pure geometry on `OriginalPoint`s. Check 5 runs only if checks 1 to 4 all pass.

1. **duplicate_corners**: any two of the four corners are identical, or within `2% × min(photoWidth, photoHeight)` of each other, in original pixels (Requirement 4.10, 4.18).
2. **nearly_collinear_corners**: any three corners form a triangle with area `< 1% × photoWidth × photoHeight`, OR any interior angle of the labeled-order quadrilateral is `< 20°` or `> 160°` (Requirement 4.11).
3. **crossed_corners**: segment (top-left→top-right) intersects segment (bottom-right→bottom-left), OR segment (top-right→bottom-right) intersects segment (bottom-left→top-left) (Requirement 4.12).
4. **out_of_order_corners**: the signed turn at every corner, walked in labeled order top-left→top-right→bottom-right→bottom-left, is not uniformly clockwise on the displayed (screen-coordinate, y-down) photograph (Requirement 4.13).
5. **wrong_start_corner** (Top_Indicator check, Requirement 4.19 to 4.22):
   1. Build a Provisional_Mapping with `homography.ts` directly from the four tapped corners (it is not produced by `Aligner`, so `Aligner.computeMapping` is still never called on a rejection, Requirement 4.15). The mapping is discarded after the check.
   2. For each card edge `e` in `top, right, bottom, left`, take `CARD_LAYOUT.topIndicatorSamplingRegion(e)`, map its four corners through the Provisional_Mapping to `OriginalPoint`s, convert them with `toWorking(…, image.scale)`, and measure the dark-pixel fraction `f_e` in the Working_Image with the same luminance rule the Decoder uses for darkness. Card edge `e = [top, right, bottom, left][k]` falls on tapped edge `k` (the edge from tapped corner `k` to `k+1`).
   3. Tapped edge `k` **carries the Top_Indicator** if `f_k ≥ 0.50` and `f_k − f_j ≥ 0.25` for every other edge `j` (assumed thresholds, Requirement 4.19). At most one edge can qualify.
   4. If edge 0 carries it: `passed` with `topIndicator: 'confirmed'`.
   5. If edge `k ∈ {1,2,3}` carries it: `rejected` with `reason: 'wrong_start_corner'` and `startFrom = { tappedIndex: k, point: corners[k] }`. The left end of tapped edge `k`, read clockwise, is tapped corner `k`, so that is the corner the user should have tapped first (Requirement 4.20).
   6. If no edge qualifies: `passed` with `topIndicator: 'indeterminate'`. The check does not reject (Requirement 4.22).

Precedence (Requirement 4.14) is therefore: duplicate_corners, nearly_collinear_corners, crossed_corners, out_of_order_corners, wrong_start_corner. The indicator is only sampled once the four geometry checks pass, so a degenerate quad never reaches the Provisional_Mapping.

On any `rejected` result the calling UI shows the retry message naming the reason and never calls `Aligner` or `decode()` (Requirement 4.15, 4.16). For `wrong_start_corner` the message says to start from the corner at the left end of the edge that carries the printed Top_Indicator, and the Highlighter draws a "Start here" label on `startFrom.point` over the unmodified photograph. Undo and restart work as for every other rejection, by keyboard or pointer (Requirement 4.17, 4.21). On `passed` with `topIndicator: 'indeterminate'`, the UI shows the notice "The top indicator could not be confirmed" and continues to `decode()` (Requirement 4.22).

### Decoder (`src/decode/decoder.ts`)

```ts
function decode(image: PreparedImage, alignmentInputs: AlignmentInputs): DecodedCard;
```

Steps, all pure given `image` and the already-validated `alignmentInputs`:

1. `workingCorners = alignmentInputs.corners.map(c => toWorking(c, image.scale))`; `workingMapping = aligner.computeMapping(workingCorners)`.
2. For each of the 24 `CARD_LAYOUT.choiceRegion(row, choice)` rects, map its corners to working pixels via `workingMapping.toImage`, sample pixel luminance inside that quad, and classify as `marked | blank | uncertain` by comparing the fraction of dark pixels against two thresholds (see Data Models, `ClassificationThresholds`).
3. Apply row validation (Requirement 5.2 to 5.10) to **all six rows**, producing each row's `RowState`, `Instruction?`, `primaryProblem?`, `secondaryProblems[]`, `explanation?`, and four `ChoiceResult`s. Diagnostics are computed and retained for every row, including rows after the first blank row, whether or not the card turns out to be valid (Requirement 5.15).
4. Determine validity. The card is **valid** if and only if no row has a `primaryProblem`. This is equivalent to Requirement 5.16/5.17: a row before the first blank row with a problem has a `primaryProblem`, and any marked or uncertain row after a blank row has at least `marked_after_blank`, so it also has a `primaryProblem`. Blank rows never have one.
5. If valid, build `program` from the rows before the first blank row (all of which are `valid` rows with an `instruction`), with 1-based `sourceRow`. If the first row is blank, `program.instructions` is empty (Requirement 5.18). If invalid, the `program` property is **absent** from the returned object. No partial Program is built for any invalid card (Requirement 5.17).
6. `mapping = rescaleMapping(workingMapping, image.scale)`. Assemble `DecodedCard` with the per-row results (choice regions in Card_Coordinates), `status`, `program` (valid only), and `mapping` (kept distinct from `RowContent`, see Data Models).

`decode` performs no I/O, reads no DOM, and is identical for upload, sample, and webcam call sites (Requirement 7.3, 21.5). Those call sites differ only in *how `image` and `alignmentInputs` are obtained*, never in what they pass to or receive from `decode`. Determinism (Requirement 5.13) follows from `decode` being a pure function of its two arguments with no hidden state (no `Date.now()`, no `Math.random()`, no mutable module-level cache keyed by anything else).

### Highlighter (`src/decode/highlighter.ts`)

```ts
function outlineQuad(mapping: CardToPhotoMapping, region: CardRect): Quad<OriginalPoint>;   // pure; used by drawing and by tests
function drawChoiceOutline(ctx: CanvasRenderingContext2D, mapping: CardToPhotoMapping, region: CardRect, style: OutlineStyle): void;
function drawCorners(ctx: CanvasRenderingContext2D, corners: OriginalPoint[]): void;       // the tapped/detected outer marker corners
function drawStartHere(ctx: CanvasRenderingContext2D, point: OriginalPoint): void;          // wrong_start_corner retry
```

`ctx` is the overlay canvas at the original photograph's full resolution, so every coordinate the Highlighter handles is an `OriginalPoint` and no scale parameter exists. Every outline is computed by mapping the `CARD_LAYOUT` region through `mapping.toImage` (the original-pixel mapping returned by `decode`), never by independently re-deriving a position. The Diagnostic_Screen, the Desk_View's pencil-ring, and any future consumer therefore draw from the same geometry source (Requirement 6.2). Corner points are drawn exactly at the tapped outer marker corners, which are also the ground-truth points for corners. `OutlineStyle` encodes a distinct line dash pattern and text label per classification (`marked | blank | uncertain`) and per debugger state (`collision-source`, `repeat-supplier`), satisfying the no-color-only requirement (6.3, 16.3).

### Maze (`src/maze/maze.ts`)

```ts
type TileKind = 'floor' | 'wall' | 'exit';
interface Maze {
  width: number; height: number;
  tile(col: number, row: number): TileKind; // 'wall' for any out-of-grid coordinate
  start: { col: number; row: number };
  startHeading: Heading; // 'north' | 'east' | 'south' | 'west'
}
const MAZE: Maze; // the one level: start (1,3) facing north; floor (1,2); wall (1,1); exit (2,2); all else wall
function describeMaze(m: Maze): { tiles: TileKind[][]; start; startHeading }; // used by renderer and Card_Printer
```

### Interpreter (`src/interpreter/interpreter.ts`)

```ts
function run(program: Program, maze: Maze): ExecutionTrace;
```

Pure, synchronous, total: given any `Program` (an array of `Instruction` with 1-based source row numbers) and `Maze`, produces an `ExecutionTrace` (`StepRecord[]`) with no reference to images, photographs, or `DecodedCard` (Requirement 9.6). `run` is used for both "Run" (call once, replay the whole trace) and "Step" (call once at program start, then the UI advances an index into the already-computed trace one entry at a time) — see "Step vs Run equivalence" below. The App calls `run` only through `hasInstructions(card)`, which narrows a `DecodedCard` to the `status: 'valid'` variant with a non-empty `program`.

### UI layer

- **Corner_Tap_Fallback** (`src/ui/CornerTapFallback.tsx`): manages the 0–4 tap sequence. Each prompt names the next corner and uses the tap-target wording from "Coordinate systems" (outer corner of the black marker square). It records each tap unmodified as an `OriginalPoint`. On the fourth tap it calls `validateCorners(corners, image)`. On `rejected` it shows the plain-language reason (for `wrong_start_corner`, it also shows "Start here" on the photograph at `startFrom.point` through the Highlighter) and offers undo/restart. On `passed` it calls `decode(image, { corners })`, and shows the non-blocking "top indicator could not be confirmed" notice when `topIndicator` is `indeterminate`. All actions are fully keyboard-operable (Requirement 4.7, 4.17, 4.21). From Milestone 1 it also provides precise placement, supporting Requirements 4.4 and 4.7:
  - **Keyboard nudging.** The active corner (the one just tapped, or the one selected for adjustment) moves with the arrow keys by 1 original pixel, or by 10 original pixels with Shift held. Nudged positions are still stored unmodified as `OriginalPoint`s with no snapping, and `validateCorners` runs only after the user confirms the fourth corner.
  - **Zoomed loupe.** For touch and pointer input, a magnified view (for example 4x) of the photograph around the active point is shown while placing or dragging a corner, with a crosshair at the exact point, so the user can aim at the outer corner of the marker square. The loupe is display only and does not change the recorded coordinates beyond the point the user commits.
- **Diagnostic_Screen** (`src/ui/DiagnosticScreen.tsx`, Milestone 1): renders the original photo, calls `Highlighter` for all 24 regions and the 4 corners, and lists per-row state/explanation from `DecodedCard.rows`. It does this for every card, valid or invalid, because the diagnostics of all six rows are always retained.
- **Desk_View** (`src/ui/DeskView.tsx`, Milestone 3): side-by-side (≥900px) or stacked (<900px) photo + maze, driven entirely by `{ trace: ExecutionTrace, currentIndex: number }`. Run/Step/Reset only ever mutate `currentIndex` (and re-invoke `run()` on rescan); they never recompute ghost state from `Maze` directly (Requirement 13.8).
- **Run/Step gating** (single place, `src/ui/cardGate.ts`): `status === 'invalid'` → Run and Step disabled, the Interpreter is not invoked, and the screen shows the row problems labeled as a card-reading problem (Requirement 5.12, 5.17, 13.7). `isEmptyCard(card)` → Run and Step disabled and the message "This card has no instructions", labeled as an empty card and not as a card-reading problem or a collision (Requirement 5.18). `hasInstructions(card)` → `run(card.program, MAZE)` is called and Run/Step are enabled.
- **Debugger** (`src/ui/Debugger.tsx`): pure presentational function of the current `StepRecord`, producing the collision/escape/turn sentences and driving the ARIA live region text.

## Data Models

Coordinate conventions (also recorded in the Steering_Document, Requirement 19.2). The full definitions, units, and transform are in "Coordinate systems" and "Image scale" under Components and Interfaces.

- **Worksheet coordinates**: millimetres on the 190 × 260 mm logical page, origin top-left, x right, y down (`WorksheetPoint`, `WorksheetRect`). Used only by the Card_Printer for page placement and for elements outside the Scan_Area.
- **Card_Coordinates (scan-area coordinates)**: `[0,1] × [0,1]` over the 170 mm square Scan_Area, origin at the outer top-left corner of the top-left Corner_Marker, u right, v down, in printed orientation (`CardPoint`, `CardRect`). All `Card_Layout` scan-area regions and `DecodedCard` choice regions use this. The Corner_Markers' outer corners are exactly `(0,0)`, `(1,0)`, `(1,1)`, `(0,1)`.
- **Original pixels**: continuous `{ x, y }` in the original photograph, origin at the top-left corner of the top-left pixel, x right, y down (`OriginalPoint`). `Alignment_Inputs`, `Ground_Truth_Position`s, the Highlighter, and `DecodedCard.mapping` use this.
- **Working pixels**: the same convention in the Working_Image (`WorkingPoint`). Related to original pixels only by `ScaleFactor`; used only inside `decode()` and the Top_Indicator sampling.
- **Maze coordinates**: zero-based `(column, row)`, origin top-left of the grid, column increasing right (east), row increasing down (south). Heading `north` decreases row, `south` increases row, `east` increases column, `west` decreases column, i.e. screen-down convention, matching the Desk_View canvas.

```ts
type Instruction = 'Forward' | 'Turn_Left' | 'Turn_Right' | 'Repeat_Previous';
type Heading = 'north' | 'east' | 'south' | 'west';
type ChoiceClassification = 'marked' | 'blank' | 'uncertain';
type CardReadingProblem = 'uncertain_mark' | 'multiple_marks' | 'marked_after_blank' | 'repeat_without_action';
type RowState = 'valid' | 'blank' | CardReadingProblem;
type Outcome = 'moved' | 'turned' | 'collision' | 'exit_reached';

// Point, Rect, Size, CardPoint, CardRect, OriginalPoint, WorkingPoint, WorksheetPoint, ScaleFactor: see "Image scale".

interface ClassificationThresholds {
  markedMinDarkFraction: number;    // >= this fraction of dark pixels in region => candidate marked
  blankMaxDarkFraction: number;     // <= this fraction => blank
  // (blankMaxDarkFraction, markedMinDarkFraction) exclusive band => uncertain
}

interface ChoiceResult {
  rowIndex: number;        // 0-based
  choiceIndex: 0 | 1 | 2 | 3;
  instruction: Instruction; // the Instruction this choice region represents
  classification: ChoiceClassification;
  region: CardRect;         // Card_Coordinates, from Card_Layout
}

interface RowResult {
  rowIndex: number;
  state: RowState;
  instruction?: Instruction;           // present only when state === 'valid'
  primaryProblem?: CardReadingProblem; // present when state is a CardReadingProblem
  secondaryProblems: CardReadingProblem[]; // Problem_Precedence order, excludes primaryProblem
  explanation?: string;                // plain language, present when primaryProblem is set
  choices: [ChoiceResult, ChoiceResult, ChoiceResult, ChoiceResult];
}

interface RowContent {
  // The mapping-independent part of a Decoded_Card, comparable across two different photographs
  // of the same physical card (Requirement 7.8, 11.6, 18.5). Always holds all six rows.
  rows: [RowResult, RowResult, RowResult, RowResult, RowResult, RowResult];
}

interface Program {
  instructions: { instruction: Instruction; sourceRow: number }[]; // sourceRow is 1-based; rows up to the first blank row; empty for a blank first row
}

interface DecodedCardBase extends RowContent {
  mapping: CardToPhotoMapping; // Card_Coordinates -> original photograph pixels, the alignment actually used
}

// `program` exists only for a valid card (Requirement 5.15 to 5.18). For an invalid card the property is absent, never partial.
type DecodedCard =
  | (DecodedCardBase & { status: 'valid';   program: Program })
  | (DecodedCardBase & { status: 'invalid'; program?: undefined });

// Derived predicates used by the UI (single definition, no duplicated logic):
function hasInstructions(c: DecodedCard): c is DecodedCard & { status: 'valid' } { return c.status === 'valid' && c.program.instructions.length > 0; }
function isEmptyCard(c: DecodedCard): boolean { return c.status === 'valid' && c.program.instructions.length === 0; }

interface AlignmentInputs {
  corners: [OriginalPoint, OriginalPoint, OriginalPoint, OriginalPoint]; // outer corner of each Corner_Marker; labeled order: TL, TR, BR, BL
}

interface GroundTruthPosition {
  // original photograph pixels; from the generating transform for generated images,
  // hand-annotated and stored with the test fixture for real photographs.
  point: OriginalPoint;
  label: string; // e.g. "row3-choice2-center", "corner-TL" (outer corner of the TL marker square)
}

interface StepRecord {
  sourceRow: number;            // 1-based row that produced this step
  supplyingRow?: number;        // present only for Repeat_Previous steps; the earliest non-repeat row
  before: { position: { col: number; row: number }; heading: Heading };
  after: { position: { col: number; row: number }; heading: Heading };
  attemptedTile: { col: number; row: number } | null; // null for turns
  outcome: Outcome;
}

type ExecutionTrace = StepRecord[];

interface Maze {
  width: number; height: number;
  tile(col: number, row: number): 'floor' | 'wall' | 'exit';
  start: { col: number; row: number };
  startHeading: Heading;
}
```

### Why `RowContent` and `DecodedCard` are separate types

Requirement 7.8, 11.6, and 18.5 require comparing two photographs' decoded content *without* requiring equal alignment mappings, while separately checking each photograph's own mapping against its own ground truth. Making `RowContent` a real, independently-constructible type (rather than "ignore the `mapping` field by convention") lets the Demo_Card_Pair equality test take the type `RowContent` and makes it a type error to accidentally diff two `DecodedCard`s including their mappings. `status` and `program` are pure functions of `rows`, so they are outside `RowContent`; the Demo_Card_Pair test compares Programs separately.

### Why `program` is absent, not empty, for an invalid card

A discriminated union makes it a compile error to read `card.program.instructions` without first narrowing to `status === 'valid'`. The App's only path to the Interpreter is `hasInstructions(card)`, so no code path can run a truncated Program from a card that has a problem row. An empty Program (blank first row) is a valid card with zero instructions, and is distinguished from an invalid card by `status`.

### Step vs Run equivalence

`Run` and `Step` both consume the *same* precomputed `ExecutionTrace` returned by one `run(program, maze)` call made at scan/rescan time. `Step` advances a UI-local `currentIndex` by 1 and renders `trace[currentIndex]`; `Run` advances `currentIndex` through every remaining entry in order, rendering each as it goes (synchronously or via a reduced-motion-aware animation ticker). Because both read from the identical trace array, Requirement 13.5 (Run's final state equals Step-to-completion's final state) holds structurally — there is no second "run to completion" code path that recomputes anything; `Run` is "Step, repeatedly, without waiting for the user."

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The Decoder, Corner_Validation, Aligner, and Interpreter are all pure functions over well-defined input spaces (pixels and corner points; card rows and classifications; programs and maze state), which makes them strong property-based testing candidates. UI rendering, browser-API integration (file upload, webcam, print), and accessibility are not — those are covered as unit/integration/example tests in the Testing Strategy section instead.

### Property 1: Homography round trip

For any four non-degenerate `AlignmentInputs` corners (passing `Corner_Validation`) and any point `p` in Card_Coordinates, mapping `p` to an original photograph point and back (`mapping.toCard(mapping.toImage(p))`) SHALL yield a point equal to `p` within floating-point tolerance.

**Validates: Requirements 3.1, 3.2**

### Property 2: Transform-invariant Row_Content

For any Card marked with any valid combination of row choices, and for any combination of (a) rotation up to 30 degrees, (b) perspective tilt up to 25 degrees, (c) brightness gradient up to 40 percent across the Card, and (d) corner points obtained either by simulated tapping or by simulated automatic detection, decoding the transformed, correctly-aligned image SHALL produce `RowContent` identical to decoding the untransformed image of the same marks.

**Validates: Requirements 3.3, 3.4, 3.5, 4.8, 4.9, 21.5**

### Property 3: Ground-truth alignment accuracy

For any fixture image with known `Ground_Truth_Position`s and its corresponding `AlignmentInputs` (tapped or detected at the outer corner of each Corner_Marker), the Highlighter-drawn position of each of the four corners and the center of every Choice region SHALL lie within the `Alignment_Tolerance` (5 percent of that Choice region's ground-truth width) of its `Ground_Truth_Position`.

**Validates: Requirements 3.8, 6.10, 18.8**

### Property 4: Corner_Validation rejects the defined cases in the defined precedence

For any four corner points constructed to satisfy one or more of the four geometry rejection conditions (duplicate within 2 percent of the shorter photo side; nearly collinear by the area or angle thresholds; crossed diagonals/edges; non-clockwise labeled order), `validateCorners` SHALL return the first applicable reason in the fixed order duplicate_corners, nearly_collinear_corners, crossed_corners, out_of_order_corners. For any four corners that pass all four geometry checks and whose Provisional_Mapping places the printed Top_Indicator on a tapped edge other than the tapped top edge, `validateCorners` SHALL return `wrong_start_corner`, ordered after all four geometry reasons. For any four corners that satisfy none of the five conditions, it SHALL return `passed`.

**Validates: Requirements 4.10, 4.11, 4.12, 4.13, 4.14, 4.19, 4.20**

### Property 5: Corner_Rejection prevents decoding and preserves the photo

For any four corner points for which `validateCorners` returns a `rejected` result (any of the five reasons), the App SHALL NOT call `Aligner.computeMapping` or `decode`, SHALL NOT produce a `Decoded_Card`, SHALL NOT invoke the Interpreter, and the displayed photograph reference SHALL remain the original, unmodified image.

**Validates: Requirements 4.15, 4.16, 4.18, 4.21**

### Property 6: Classification depends only on pixels inside the region

For any generated card image and any pixel changes made strictly outside all 24 Choice regions (as defined by `Card_Layout` mapped through the image's own alignment), decoding before and after those changes SHALL produce identical Choice classifications for all 24 regions.

**Validates: Requirements 5.1**

### Property 7: Row state, validity, and Program presence

For any sequence of six generated rows, a row SHALL be `blank` if and only if it has no marked or uncertain Choice. The decoded card SHALL have `status: 'valid'` if and only if no row has a `primaryProblem`. When the card is valid, `program` SHALL be present and SHALL equal exactly the decoded Instructions of the rows before the first blank row (all six rows if none is blank), and SHALL be empty if the first row is blank. When the card is invalid, the `program` property SHALL be absent, and no partial Program SHALL exist.

**Validates: Requirements 5.2, 5.3, 5.16, 5.17, 5.18**

### Property 8: Problem_Precedence correctness

For any generated row constructed to trigger any subset of the four conditions (`uncertain_mark`, `multiple_marks`, `marked_after_blank`, `repeat_without_action`), the Decoder SHALL record exactly the conditions that independently apply, SHALL report the first of those in Problem_Precedence order as `primaryProblem`, SHALL list every other applicable condition in `secondaryProblems` in Problem_Precedence order, SHALL set `state` to the type of `primaryProblem`, and SHALL populate the row number, primary problem type, secondary problems, and a plain-language explanation whenever `primaryProblem` is set.

**Validates: Requirements 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.11**

### Property 9: Clean valid rows decode to their marked instruction

For any row with exactly one marked Choice, no uncertain Choice, no earlier blank row, and no recorded condition, the Decoder SHALL set that row's state to `valid` with `instruction` equal to the marked Choice's instruction.

**Validates: Requirements 5.10**

### Property 10: Any card-reading problem blocks the Interpreter

For any `Decoded_Card` containing at least one row with a `primaryProblem`, `status` SHALL be `'invalid'`, `program` SHALL be absent, `hasInstructions` SHALL be false, and the App SHALL NOT invoke the Interpreter.

**Validates: Requirements 5.12, 5.17**

### Property 11: Decoder determinism

For any pixel data and any `AlignmentInputs`, calling `decode` twice with the same two arguments SHALL produce two `DecodedCard` values that are deeply equal in every field, including the alignment mapping, every Choice classification, every primary and secondary problem, every explanation, the `status`, and the `program` (or its absence).

**Validates: Requirements 5.13**

### Property 12: Layout-derived printing and worksheet geometry

For every Choice region index (row 0–5, choice 0–3), the position rendered by the Card_Printer SHALL equal `CARD_LAYOUT.choiceRegion(row, choice)` mapped through `cardToWorksheet`. For every Worksheet-only region (printed maze, Ghost start info, Predict_Run_Fix exercise), that region SHALL NOT intersect `CARD_LAYOUT.scanArea()` or any Choice region, and `CARD_LAYOUT.scanArea()` SHALL equal the bounding box of the four `cornerMarkerRegion()` outer edges in Worksheet coordinates. For every corner, `alignmentPoint(corner)` SHALL be the outer corner of `cornerMarkerRegion(corner)`, and for every edge, `topIndicatorSamplingRegion(edge)` SHALL lie inside the Scan_Area, SHALL NOT intersect any marker, row, or Choice region, and SHALL lie inside `topIndicatorBar()` only for the top edge.

**Validates: Requirements 1.9, 1.10, 1.11, 1.12, 4.19, 10.11, 17.4**

### Property 13: Instruction semantics

For any `Maze` and any `Program`, executing `Forward` when the tile ahead is open floor SHALL move the Ghost one tile in its heading with Outcome `moved`; executing `Forward` when the tile ahead is a wall or outside the grid SHALL leave position and heading unchanged, record the attempted tile, record Outcome `collision`, and stop execution of all later rows; entering the exit tile SHALL record Outcome `exit_reached` and stop execution; and executing `Repeat_Previous` SHALL execute the most recent preceding `Forward`/`Turn_Left`/`Turn_Right` action one additional time with the same resulting Outcome that action would produce if executed directly from the same state.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7**

### Property 14: Interpreter determinism

For any `Program` and `Maze`, running the Program twice from the same start state SHALL produce identical `Execution_Trace`s.

**Validates: Requirements 8.8**

### Property 15: Four right turns is a heading identity

For any starting heading, executing four consecutive `Turn_Right` instructions SHALL leave the Ghost's heading equal to its starting heading.

**Validates: Requirements 8.9**

### Property 16: Turns are tile-independent

For any Ghost position and heading, including one where the tile directly ahead is a wall or outside the grid, executing `Turn_Left` or `Turn_Right` (directly or via `Repeat_Previous`) SHALL record Outcome `turned`, SHALL leave position unchanged, SHALL record the attempted tile as `none`, and SHALL NOT depend on the content of the tile ahead.

**Validates: Requirements 8.10, 8.11, 8.12, 18.9**

### Property 17: Repeat attribution resolves to the earliest non-repeat row

For any `Program` containing a chain of one or more `Repeat_Previous` rows following an earlier `Forward`, `Turn_Left`, or `Turn_Right` row, every `Repeat_Previous` `Step_Record` in that chain SHALL attribute `supplyingRow` to that earliest non-repeat row.

**Validates: Requirements 9.3, 9.5**

### Property 18: Printed maze is a pure derivation of the Maze data structure

For any `Maze` value, the tile grid, start tile, and start heading produced by `describeMaze` and rendered by the Card_Printer SHALL structurally equal the `Maze`'s own data, and changing any tile, the start, or the start heading in the `Maze` SHALL produce a correspondingly changed printed representation with no independent second definition.

**Validates: Requirements 10.4, 10.9, 10.10**

### Property 19: Step/Run equivalence

For any `Program` and `Maze`, the final Ghost position, heading, and Outcome shown after activating Run from Reset SHALL equal the final position, heading, and Outcome shown after activating Step once for every `Step_Record` in the `Execution_Trace` from Reset.

**Validates: Requirements 13.5**

### Property 20: Collision messages never name a resolving instruction

For any `Step_Record` with Outcome `collision`, the Debugger's one-sentence collision message SHALL NOT contain the name of any `Instruction` (`Forward`, `Turn_Left`, `Turn_Right`, `Repeat_Previous`) that would resolve the collision if substituted into that row.

**Validates: Requirements 14.4**

### Property 21: Top_Indicator check outcome

For any generated Card photograph in which the printed top edge lies on any of the four sides of the photograph (the Card rotated by 0, 90, 180, or 270 degrees, with the four geometry checks passing) and for any clockwise tap sequence starting at any of the four marker outer corners, `validateCorners` SHALL return `passed` with `topIndicator: 'confirmed'` if and only if the first tapped corner is the printed top-left corner; otherwise it SHALL return `wrong_start_corner` with `startFrom.point` equal to the tapped corner at the left end of the edge that carries the printed bar when that edge is read as the top. For any such photograph in which no tapped edge's sampling region satisfies both the 50 percent dark-fraction threshold and the 25 percentage-point margin over every other edge (for example, the bar removed), `validateCorners` SHALL return `passed` with `topIndicator: 'indeterminate'` and SHALL NOT reject.

**Validates: Requirements 4.19, 4.20, 4.22**

### Property 22: Scale invariance of decoding and overlay placement

For any generated Card photograph, any marking, and any `ScaleFactor` in {1, 0.5, 0.25}, with the same four corners given in original photograph pixels, `decode` of the image prepared at that scale SHALL produce `RowContent` equal to the `RowContent` at scale 1, and the original-pixel `outlineQuad` center of every Choice region and the drawn position of each of the four corners SHALL lie within the `Alignment_Tolerance` of their `Ground_Truth_Position`s in original photograph pixels. `validateCorners` SHALL return the same result at every scale.

**Validates: Requirements 2.6, 18.19**

### Property 23: Diagnostics are retained for every row

For any six-row mark pattern, valid or invalid, the decoded card SHALL contain exactly six `RowResult`s, each with four `ChoiceResult`s carrying a classification and a region, and each row's `state`, `primaryProblem`, and `secondaryProblems` SHALL equal those produced when the same row is evaluated in isolation with its prior-row context, including every row after the first blank row. The presence or absence of `program` SHALL NOT change any row's diagnostics.

**Validates: Requirements 5.15, 5.17**

## Error Handling

| Condition | Where detected | App behavior |
|---|---|---|
| Unsupported/undecodable image file | Upload handler, before `decode` | Show a message naming the problem; offer photo upload and "Try a sample card" (Requirement 2.2). No partial `DecodedCard` is created. |
| Corner_Rejection (any of the five reasons, including `wrong_start_corner`) | `validateCorners`, before Aligner/Decoder | Show a plain-language retry message naming the specific reason; offer undo/restart; keep the original photograph displayed and unmodified; `Aligner` and `decode` are never called (Requirement 4.15–4.18). For `wrong_start_corner`, name the corner to start from and mark it "Start here" on the photograph (Requirement 4.20, 4.21). |
| Top_Indicator indeterminate (no edge meets the 4.19 thresholds) | `validateCorners`, check 5 | Not a rejection. Decoding continues and a non-blocking notice says the top indicator could not be confirmed (Requirement 4.22). |
| Automatic corner detection fails (Milestone 4) | Auto-detector, before Aligner | Show "corners were not found"; offer `Corner_Tap_Fallback` (Requirement 3.7). Falls back to the same validated-tap path, not a separate decode path. |
| Row has a `primaryProblem` (any `CardReadingProblem`), so the card is `invalid` | `decode`, row validation step | `DecodedCard` is still produced with diagnostics for all six rows and shown on the Diagnostic_Screen with the explanation and secondary problems. `program` is absent. The App labels it a card-reading problem, disables Run and Step, and does not invoke the Interpreter (Requirement 5.12, 5.15–5.17). This is expected, recoverable user input, not an exception. |
| First row blank (empty card) | `decode`, validity step | `status: 'valid'` with an empty Program. Run and Step are disabled and the App shows that the card has no instructions, labeled as an empty card and not as a card-reading problem or a collision (Requirement 5.18). |
| Collision during execution | Interpreter | Not an error: a normal `Outcome`. Execution stops; Debugger explains which row and which tile, without suggesting a fix (Requirement 14.3, 14.4). |
| Camera permission denied / no camera (Milestone 4) | Webcam capture handler | Show "camera is unavailable"; present photo upload and "Try a sample card" controls in that same message (Requirement 21.3). Camera stream is stopped on exit or capture in all cases (Requirement 21.4). |
| Numerically degenerate homography (near-zero determinant despite passing Corner_Validation) | `computeMapping` | Defensive guard: Corner_Validation's area/angle thresholds are chosen so a passing quad cannot produce a singular matrix in practice; `computeMapping` still checks the determinant and throws a typed `AlignmentError`, which the calling UI treats the same as a Corner_Rejection (retry message, no decode). Covered by a unit test with a near-threshold quad rather than a property, since it is a defensive fallback rather than a primary behavior. |
| Oversized photo (very large camera/upload resolution) | `prepareImage`, before sampling | The App computes the working size (`min(1, 1600 / longest side)`, rounded), derives the per-axis `ScaleFactor` from it, and resamples to a Working_Image before any sampling or alignment math, so classification thresholds calibrated in Data Models remain valid and performance stays bounded. This happens identically for every Input_Source. The original photograph is kept at full resolution for display and overlays (Requirement 2.5, 2.6). |

## Testing Strategy

### Unit and example tests

- Layout consistency: every `Card_Layout` accessor is defined once, `scanArea()` matches the corner markers' bounding box, `alignmentPoint(corner)` is each marker's outer corner, `cardToWorksheet` and `worksheetToCard` are inverses, the four Top_Indicator sampling regions avoid markers, rows, and Choice regions, and worksheet-only regions never intersect the scan area or any Choice region (backs Property 12, also exercised directly as a layout fixture test).
- Printed-card-equals-layout test for A4 and US Letter target page sizes, including that rendered marker outer corners equal `cardToWorksheet(alignmentPoint(corner))` (Requirement 1.8, 17.2).
- Round-trip fixture test: generate a marked image directly from `Card_Layout`, decode it, and assert the `DecodedCard` equals the marks that were generated (Requirement 18.4).
- Decoder example tests: blank row, two marks in one row, an uncertain mark, a marked row after a blank row, Repeat_Previous without a preceding action, and the combined case of two marked + one uncertain choice after a blank row reporting `uncertain_mark` primary with `multiple_marks`/`marked_after_blank` secondaries in order (Requirement 18.2, 18.10, 18.12).
- **Invalid card keeps diagnostics, no Program** (Requirement 18.20): two cases, (a) a row before the first blank row with a Card_Reading_Problem, and (b) a marked row after a blank row. For each, assert the `DecodedCard` has `status: 'invalid'`, the `program` property is absent (`'program' in card` is false), every one of the six rows retains `state`, `primaryProblem`, `secondaryProblems`, and the four Choice classifications, and the Interpreter spy is never called.
- **Valid card yields Program with all diagnostics** (Requirement 18.21): a card whose rows before the first blank row are all valid and whose later rows are blank produces `status: 'valid'` and a `program` equal to the decoded Instructions of those rows with 1-based `sourceRow`, and still retains the diagnostics of all six rows, including the blank rows.
- **Empty card** (Requirement 18.23): first row blank and no `marked_after_blank` produces `status: 'valid'` with an empty `program`, Run and Step are disabled, and the UI shows the "no instructions" message labeled as an empty card, with neither the card-reading-problem label nor the collision label present.
- Demo_Card_Pair example test: decode the real `Sample_Card` and `Corrected_Card` files through the single `decode()` pipeline and assert `RowContent` is identical for rows 1, 3, 4–6 and differs only in row 2; assert the resulting Programs are exactly `Forward, Repeat_Previous, Forward` and `Forward, Turn_Right, Forward`; verify each photograph's own alignment mapping against its own `Ground_Truth_Position`s or tapped corners in a separate assertion, never comparing the two mappings to each other (Requirement 7.8–7.10, 11.6, 18.5).
- Demo trace examples: the exact `Step_Record` sequences specified in Requirement 11.1–11.5 for both demo programs, written before any ghost animation code exists (Requirement 11.7).
- Interpreter example tests for Turn_Right/Turn_Left while facing a wall and while facing the Maze boundary, asserting Outcome `turned`, unchanged position, and attempted tile `none` (Requirement 18.9). These are concrete instances feeding the same oracle as Property 16.
- Corner_Validation named-case tests: duplicate tap, three nearly collinear corners, crossed selection, and a valid selection at the 30°/25° limits (Requirement 18.15–18.17), all concrete instances of Property 4/5.
- **Corner_Validation Top_Indicator tests**:
  - Wrong start (Requirement 18.18): a generated Card photographed with the printed top edge on a different side of the photograph (rotated 90, 180, and 270 degrees) is tapped as a clockwise sequence starting at the wrong corner. Assert `validateCorners` returns `wrong_start_corner` with `startFrom.point` equal to the tapped corner at the left end of the bar's edge, the message names that corner, the "Start here" label is drawn at that point, the Aligner, Decoder, and Interpreter spies are never called, and the original photograph reference and pixels are unchanged.
  - Correct start on the rotated card (Requirement 18.18): the clockwise sequence starting at the printed top-left corner of the same rotated Card passes with `topIndicator: 'confirmed'` and decodes to `RowContent` equal to the unrotated Card.
  - Indeterminate (Requirement 18.22): four corners pass the geometry checks and no edge meets the 4.19 thresholds (bar absent). Assert `validateCorners` returns `passed` with `topIndicator: 'indeterminate'`, `decode` is invoked, and the non-blocking notice is displayed.
  - Precedence: a quad that fails both `crossed_corners` and would fail the indicator check returns `crossed_corners`, and the pixel sampler is not called (Requirement 4.14).
- **Scale tests** (Requirement 18.19): parametrized over factors 1, 0.5, and 0.25. Render a generated photograph at original size with known `Ground_Truth_Position`s, build a `PreparedImage` whose Working_Image is that photograph downscaled by the factor with `scale` set to the factor, and pass the same four corners in original pixels. Assert (a) `RowContent` equals the factor-1 `RowContent`; (b) `outlineQuad` centers for all 24 Choice regions and the four drawn corners lie within the `Alignment_Tolerance` of the ground truth in original pixels; (c) the pure `outlineQuad` result is placed identically on a recording mock of the original-resolution overlay canvas; and (d) `toOriginal(toWorking(p, s), s)` returns `p` within 0.5 original pixel (using per-axis `scaleX`, `scaleY` from the actual working size, including photo sizes whose rounded working size is not proportional) and the branded types reject mixed use at compile time (type-level test).
- UI/accessibility/print: keyboard operability of every control, focus contrast, reduced-motion fallback, ARIA live announcements, text alternatives, print stylesheet output — all example- or audit-based, not property-based, per the "when NOT to use PBT" guidance for UI rendering.
- Browser-API integration: file upload error messaging, webcam permission denial and stream lifecycle, "Try a sample card" and "Try the corrected card" wiring — mock-based integration tests.

### Property-based tests

All 23 properties above are implemented with **fast-check** (TypeScript/Vitest-native property-based testing library), each as a single property test run for a minimum of 100 iterations, tagged with a comment referencing its design property:

```ts
// Feature: ghost-in-the-cards, Property 15: For any starting heading, executing four
// consecutive Turn_Right instructions SHALL leave the Ghost's heading equal to its starting heading.
test('four right turns return to the starting heading', () => {
  fc.assert(
    fc.property(headingArbitrary(), (heading) => { /* ... */ }),
    { numRuns: 100 }
  );
});
```

Generators of note:
- `headingArbitrary()`, `programArbitrary(maze)`, `mazeArbitrary()` for Interpreter properties (13–19).
- `rowPatternArbitrary()` generating arbitrary combinations of marked/blank/uncertain choices per row, used to construct inputs for Properties 7–10 and 23.
- `cardImageArbitrary({ rotation, tilt, brightnessGradient, quarterTurns, scale })` — renders a synthetic card image from `Card_Layout` plus a given mark pattern and transform parameters (including whole-photo 90/180/270 degree rotation and a downscale factor), used for Properties 2, 21, and 22 and the round-trip fixture test; this generator is the shared oracle behind every "decode a generated image" property. It also returns the ground-truth outer marker corners and Choice centers in original pixels.
- `cornerQuadArbitrary({ forceDuplicate, forceCollinear, forceCrossed, forceOutOfOrder, forceWrongStart })` for Properties 4 and 5, able to construct quads that trigger zero, one, or multiple rejection reasons simultaneously (to exercise precedence).

### Generated-image tests vs. real-camera tests — kept separate

Per Requirement 18.3, 18.7, and the project's risk ordering, two test classes are never mixed:

1. **Generated-image tests** (most Decoder properties, the round-trip test, transform-invariance Property 2, Top_Indicator Property 21, scale Property 22): images are rendered in-memory from `Card_Layout` with known marks and known transform parameters, so `Ground_Truth_Position`s and expected `RowContent` are exact by construction. These run in CI on every commit, need no camera, and are what Property 1–11 and the round-trip test use.
2. **Real-camera / real-photograph tests** (ground-truth alignment accuracy, Property 3; the Demo_Card_Pair example test once real photographs replace the generated fixtures): these use actual photograph files committed to the repository with hand-annotated `Ground_Truth_Position`s, recorded separately. `Build_Notes` lists generated-image results and real-camera results in separate sections (Requirement 18.7, 19.x), and the README states which real-photo items are "not yet done" until the developer captures and annotates them (Requirement 19.8 equivalent packaging note).

During development, `Sample_Card` and `Corrected_Card` are generated fixtures produced by the same `cardImageArbitrary`-style renderer (deterministic, not randomized, for these two specific images) so the full pipeline is exercised end-to-end before a camera is available; before submission both are replaced with real photographs of the same physical card, and the replacement does not require any source code change (Requirement 7.6).

### Test execution

The full suite (unit, example, and property tests) runs with one command (`vitest run`), requires no network access, and completes deterministically in CI (Requirement 18.6). Property tests use a fixed seed in CI for reproducibility of failures while still running the full 100+ iteration budget per property.

## Revision notes

- **Coordinates.** Added "Coordinate systems": Worksheet coordinates (mm, 190 × 260 mm logical page, origin top-left) and Card_Coordinates (unit square over the 170 mm square Scan_Area, origin at the outer top-left corner of the top-left marker), with the scale-and-translate transform between them. Chose the marker's outer corner as the one alignment and tap point, defined the tap wording, and fixed the Top_Indicator bar and the four edge sampling regions (40 × 5 mm, inset 3 mm, centered on each edge). Card_Layout now has separate `CardRect` and `WorksheetRect` accessors, `alignmentPoint`, `topIndicatorBar`, and `topIndicatorSamplingRegion(edge)` in place of `topIndicatorRegion()`. Card_Printer, Aligner, Highlighter, and the Provisional_Mapping description were updated to match. Property 3 and Property 12 were extended.
- **Scale.** Added "Image scale": branded `Original*`, `Working*`, `Card*`, and `Worksheet*` types, `ScaleFactor`, `MAX_WORKING_DIMENSION = 1600`, `PreparedImage`, the conversion helpers in one module, and the three places conversion happens. `PhotoPoint` was renamed `OriginalPoint`. `decode` now takes a `PreparedImage`. The Aligner became generic over pixel space with `rescaleMapping`. Added the scale tests for factors 1, 0.5, and 0.25 and Property 22.
- **Tap order.** Corner_Validation gained a fifth check, `wrong_start_corner`, run after the four geometry checks. It builds the Provisional_Mapping, samples the four edge regions, applies the 4.19 thresholds, names the start corner, and passes with a non-blocking notice when indeterminate. `validateCorners` now returns a `CornerValidationResult` and takes the `PreparedImage`. Precedence, Properties 4 and 5, and the tests were updated. Added Property 21.
- **Program only for valid cards.** `DecodedCard` is now a union on `status`. All six rows keep diagnostics. `program` is present only for `valid` and absent for `invalid`. A blank first row gives a valid card with an empty Program. The Decoder steps, UI gating (`hasInstructions`, `isEmptyCard`), and Error Handling were updated. Property 7 was rewritten, Properties 10 and 11 were updated, and Property 23 was added. The Testing Strategy gained tests for Requirements 18.20, 18.21, and 18.23.
- **Decisions recorded (square area, tap precision, detector, scale).** (1) The square 170 × 170 mm Scan_Area is accepted as designed. (2) Corner_Tap_Fallback gains keyboard nudging of the active corner (arrow keys, larger step with Shift) and a zoomed loupe for touch and pointer in Milestone 1, described in the UI layer as supporting Requirements 4.4 and 4.7, with no new requirement numbers. (3) The Milestone 4 auto-detector must output the same outer-corner alignment points as manual tapping, never centroids (Alignment points section, Aligner). (4) `ScaleFactor` is now a per-axis pair `{ scaleX, scaleY }` derived from the actual working and original sizes, so size rounding adds no error. `computeScaleFactor` now takes the working size, `workingSizeFor` no longer takes a factor, `rescaleMapping` uses a per-axis scale, and the scale tests assert the round trip within 0.5 original pixel.
- Property numbers 1 to 20 are unchanged. New properties are 21, 22, and 23.
