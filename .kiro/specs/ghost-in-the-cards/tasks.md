# Implementation Plan: Ghost in the Cards

## Overview

The design uses TypeScript, so all tasks use React 18, TypeScript, Vite, Vitest, and fast-check. The plan follows the requirement milestones.

- **Milestone 1 (tasks 1 to 13)** is the first target: a real-photo manual scanner. It covers scaffolding, Card_Layout, a printable card, generated fixtures, the Aligner and homography, Corner_Validation, the Decoder, the Highlighter, and the Diagnostic_Screen. Task 12 is the automated checkpoint. Task 13 is a user-owned physical photo test that passes with one successful real phone photo, and work stops there until the user reports the result.
- **Milestone 2 (tasks 14 to 16)**: Maze, Interpreter, trace tests written before any animation, and the printed maze and Predict_Run_Fix exercise.
- **Milestone 3 (tasks 17 to 19)**: Desk_View, Debugger, Run/Step/Reset, rescan, and the bundled demo pair.
- **Milestone 4 (tasks 20 to 23)**: automatic Corner_Marker alignment and webcam snapshot.
- **Milestone 5 (tasks 24 to 29)**: accessibility, print stylesheet, test audit, README, deployment instructions, Kiro write-up.

Rules that apply to every task:

- Do not start Milestone 2 until the user accepts Milestone 1 (task 13). Do not start Milestone 4 until the user accepts Milestone 3.
- Tasks labeled **USER-OWNED** need a physical device, a person, or a decision only the user can make. An agent must not execute them, simulate them, or record invented results for them. The agent may only prepare the checklist and leave the item "not yet done" in the Build_Notes.
- Milestone 1 test assertions cover only Corner_Validation and Decoder behavior. Interpreter-spy and playback-gating assertions live in task 17.6.
- Optional (`*`) test sub-tasks may be deferred and written together before the final audit (task 26.1). Never deferred: task 14.3 (demo outcome traces, Requirement 11.7), task 10.9 (bundled demo pair decode), and task 18.5 (full demo sequence). Tasks 10.9 and 18.5 are mandatory, not optional.
- Before deployment: run the real-photo pair (the user's replacement of the Demo_Card_Pair), the full walkthrough, and the production build (task 28). After deployment, the user verifies the walkthrough once more on the deployed URL. These steps are user-owned and no URL or result is invented.
- Never write invented results, feedback, or deployment URLs into the Build_Notes, README, or write-up.
- Generated-image results and real-camera results are recorded in separate sections of the Build_Notes (Requirement 18.7).

## Tasks

- [x] 1. Scaffold the project and Kiro artifacts
  - [x] 1.1 Scaffold the Vite, React, TypeScript, Vitest, and fast-check project
    - Create `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, and `src/main.tsx` with a placeholder `App`.
    - Add dev dependencies Vitest and fast-check. Add `npm test` as `vitest run` (single command, no network) and `npm run build` as `vite build`.
    - Configure Vitest so property tests use a fixed seed and `numRuns` of at least 100 through a shared helper (`src/testing/pbt.ts`).
    - Enable strict TypeScript so the branded pixel-space types reject mixed use.
    - _Requirements: 18.6, 20.3_
  - [x] 1.2 Add the root MIT license
    - Create `LICENSE` at the repository root with the standard MIT text. Use the copyright holder name the user gives. If the name is unknown, ask the user and do not invent one.
    - _Requirements: 20.1_
  - [x] 1.3 Write the Kiro steering document
    - Create a file in `.kiro/steering/` covering the card format, the Worksheet and Card_Coordinates conventions (units, origin, outer-corner alignment points, 170 mm square Scan_Area), original versus working pixels, accessibility rules, and the rule that every Input_Source uses the single `decode()` function.
    - _Requirements: 19.1, 19.2_
  - [x] 1.4 Create the test hook in the installed Kiro version's hook format
    - First inspect the installed Kiro version's documentation or settings to find the supported hook file format and location under `.kiro/hooks/`. Do not assume a format.
    - Create a hook that runs `npm test` when files under `src/decode/` or `src/interpreter/` change (for example a file-save trigger with a path matcher), using that supported format.
    - Record the format found and the source of that information in the Build_Notes.
    - _Requirements: 19.1, 19.3_
  - [x] 1.5 Create the Build_Notes file early
    - Create `BUILD_NOTES.md` with these sections: decisions, commands run, results (generated-image tests), results (real-camera tests), failures, hook verification, and a "needs the developer's physical test or recording" list with each item marked "not yet done".
    - Seed the user-owned list with: real-photo scan test (task 13), webcam test (task 23), real Demo_Card_Pair photographs and hand-annotated Ground_Truth_Positions (task 28), demo recording, and deployment URL.
    - _Requirements: 18.7, 19.5, 19.7, 19.8_

- [x] 2. Define shared types and image scale handling
  - [x] 2.1 Implement branded types, domain types, and the scale module
    - In `src/types.ts`, define the branded `Original*`, `Working*`, `Card*`, and `Worksheet*` point, rect, and size types, `Instruction`, `Heading`, `ChoiceClassification`, `CardReadingProblem`, `RowState`, `ChoiceResult`, `RowResult`, `RowContent`, `Program`, `DecodedCard` (union on `status`), `AlignmentInputs`, and `GroundTruthPosition`.
    - In `src/image/scale.ts`, implement `MAX_WORKING_DIMENSION = 1600`, `workingSizeFor`, `computeScaleFactor` (per-axis), `toWorking`, `toOriginal`, and a pure `prepareImage` pixel resampler that returns a `PreparedImage`. This is the only module that converts between original and working pixels.
    - _Requirements: 2.6, 5.14, 5.15_
  - [ ]* 2.2 Write unit tests for the scale module
    - Test that `toOriginal(toWorking(p, s), s)` returns `p` within 0.5 original pixel, including sizes whose rounded working size is not proportional, that no upscaling occurs, and a type-level test that mixed pixel spaces fail to compile.
    - _Requirements: 2.6, 18.19_

- [x] 3. Implement the Card_Layout
  - [x] 3.1 Implement `CARD_LAYOUT` in `src/card/cardLayout.ts`
    - Define the 190 by 260 mm page, the 170 mm Scan_Area at Worksheet (10, 10), `cardToWorksheet` and `worksheetToCard`, six `rowRegion`s, 24 `choiceRegion`s (fixed order Forward, Turn_Left, Turn_Right, Repeat_Previous), four 8 mm `cornerMarkerRegion`s, `alignmentPoint` (outer corners), `topIndicatorBar` (44 by 9 mm), four `topIndicatorSamplingRegion`s (40 by 5 mm, inset 3 mm), `workedExampleRegion`, and the header/title text region, as Card_Coordinates regions.
    - Everything that makes up the card lies inside the 170 mm square Scan_Area: the six rows, the Choices, the four corner markers, the top indicator bar, the short worked example, and the header/title. None of these may be placed below the Scan_Area.
    - Only the printed maze, the Ghost start information, and the Predict_Run_Fix exercise lie below the Scan_Area. Define these three as Worksheet-only regions (`printedMazeRegion`, `ghostStartInfoRegion`, `predictRunFixRegion`) at Worksheet y of 186 mm or more. `scanArea()` is the square bounding box itself, not a region below it.
    - Keep every Choice and the worked example at least 4 mm clear of the sampling regions and the bar, and keep all text areas (including the header/title) outside every Choice region.
    - _Requirements: 1.1, 1.2, 1.6, 1.9, 1.11, 1.12, 4.19_
  - [ ]* 3.2 Write the layout-consistency property test
    - **Property 12: Layout-derived printing and worksheet geometry** (layout part: Scan_Area equals the marker bounding box, `alignmentPoint` is each marker's outer corner, sampling regions avoid markers, rows, and Choices, and only the top region lies inside the bar, Worksheet-only regions avoid the Scan_Area and every Choice, `cardToWorksheet` and `worksheetToCard` are inverses).
    - **Validates: Requirements 1.9, 1.11, 1.12, 4.19**

- [x] 4. Implement the Card_Printer and printable card
  - [x] 4.1 Implement `renderWorksheet` for the card only
    - In `src/card/renderWorksheet.ts`, draw, all inside the Scan_Area, the header/title, six numbered rows with four labeled Choices each, four solid black Corner_Markers whose outer corners sit on the Scan_Area corners, the Top_Indicator bar, and a worked example showing one shaded row and its meaning. Use only black and white. Take every position from `CARD_LAYOUT` through `cardToWorksheet`.
    - Leave the maze, start information, and exercise regions empty in this milestone.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.9_
  - [x] 4.2 Add the print-card page and control
    - Create `src/card/CardPrinter.tsx` that shows the worksheet preview and a "Print card" button that calls `window.print()`. Add a minimal print stylesheet that prints only the worksheet, scaled uniformly and never above 1:1 on A4 and US Letter.
    - _Requirements: 1.8, 17.3_
  - [ ]* 4.3 Write printer geometry tests
    - **Property 12: Layout-derived printing and worksheet geometry** (printer part: rendered Choice rects equal `cardToWorksheet(choiceRegion)`, rendered marker outer corners equal `cardToWorksheet(alignmentPoint(corner))`, and the drawing fits the A4 and US Letter printable margins).
    - **Validates: Requirements 1.8, 1.10**

- [x] 5. Implement the Aligner and homography
  - [x] 5.1 Implement `homography.ts`, `aligner.ts`, and `rescaleMapping`
    - Build the DLT solve with Gaussian elimination on the 8 by 8 system, with no runtime dependency. Implement `computeMapping` (generic over `original` and `working`), `toImage` and `toCard` (matrix inverse), and a determinant guard that throws a typed `AlignmentError`.
    - Add `rescaleMapping` in `src/image/scale.ts` that composes the homography with `diag(1/scaleX, 1/scaleY, 1)`.
    - _Requirements: 3.2, 4.5, 4.8, 2.6_
  - [ ]* 5.2 Write the homography round-trip property test
    - **Property 1: Homography round trip**
    - **Validates: Requirements 3.1, 3.2**
  - [ ]* 5.3 Write a unit test for the degenerate-quad guard
    - Test that a near-threshold quad throws `AlignmentError` and that a quad passing the thresholds maps without error.
    - _Requirements: 4.5_

- [x] 6. Build the generated fixtures
  - [x] 6.1 Implement the pixel-buffer card renderer with transforms
    - In `src/testing/cardRenderer.ts`, render a card from `CARD_LAYOUT` and a mark pattern (marked, blank, or uncertain shading per Choice) into an in-memory pixel buffer with no canvas dependency. Support rotation up to 30 degrees, perspective tilt up to 25 degrees, a brightness gradient up to 40 percent, whole-photo quarter turns, and downscale.
    - Return the pixels plus the ground-truth outer marker corners and Choice centers in original pixels, computed from the generating transform.
    - _Requirements: 3.3, 3.4, 3.5, 4.9, 18.3, 18.4_
  - [x] 6.2 Implement the fast-check generators
    - In `src/testing/arbitraries.ts`, implement `cardImageArbitrary({ rotation, tilt, brightnessGradient, quarterTurns, scale })`, `rowPatternArbitrary()`, and `cornerQuadArbitrary({ forceDuplicate, forceCollinear, forceCrossed, forceOutOfOrder, forceWrongStart })`. Add the Interpreter generators later in task 14.
    - _Requirements: 18.3, 18.15, 18.16, 18.17, 18.18_
  - [x] 6.3 Generate the Sample_Card and Corrected_Card fixtures
    - Add a script that deterministically renders two separate image files, `public/demo/sample-card.png` (rows 1 to 3: Forward, Repeat_Previous, Forward) and `public/demo/corrected-card.png` (same card, only row 2 changed to Turn_Right), plus a JSON file of each image's Ground_Truth_Positions. Document that the files are generated fixtures and can be swapped for real photographs without code changes.
    - Pick and record in the Build_Notes the PNG encoder used. Prefer a small MIT-licensed dev dependency, or a small local encoder.
    - _Requirements: 7.5, 7.6, 7.9, 7.10_
  - [ ]* 6.4 Write renderer self-tests
    - Test that ground-truth corners and centers equal the generating transform applied to the layout, that identity transform output decodes layout regions at the expected pixels, and that both fixtures differ only in the row 2 region.
    - _Requirements: 6.10, 7.8, 18.4_

- [x] 7. Implement Corner_Validation
  - [x] 7.1 Implement shared pixel sampling utilities
    - In `src/image/sampling.ts`, implement the single luminance and darkness rule and a function that returns the dark-pixel fraction inside a quad of a Working_Image. Corner_Validation and the Decoder both use it.
    - _Requirements: 5.1, 4.19_
  - [x] 7.2 Implement the four geometry checks
    - In `src/decode/cornerValidation.ts`, implement `duplicate_corners` (within 2 percent of the shorter photo side), `nearly_collinear_corners` (triangle area under 1 percent of the photo area, or an interior angle under 20 or over 160 degrees), `crossed_corners`, and `out_of_order_corners` (non-clockwise turn on the y-down photograph), returning the first failure in that order.
    - _Requirements: 4.10, 4.11, 4.12, 4.13, 4.14, 4.18_
  - [x] 7.3 Implement the Top_Indicator check and `validateCorners`
    - Add check 5: build the Provisional_Mapping directly from `homography.ts` (not through `Aligner`), map the four sampling regions, convert with `toWorking`, measure dark fractions, and apply the 50 percent and 25 percentage-point thresholds. Return `passed` with `confirmed`, `wrong_start_corner` with `startFrom`, or `passed` with `indeterminate`. Do not sample pixels when a geometry check fails.
    - _Requirements: 4.5, 4.14, 4.15, 4.19, 4.20, 4.22_
  - [ ]* 7.4 Write the Corner_Validation precedence property test
    - **Property 4: Corner_Validation rejects the defined cases in the defined precedence**
    - **Validates: Requirements 4.10, 4.11, 4.12, 4.13, 4.14, 4.19, 4.20**
  - [ ]* 7.5 Write the Top_Indicator outcome property test
    - **Property 21: Top_Indicator check outcome** (rotations of 0, 90, 180, and 270 degrees, all four start corners, and the bar-removed indeterminate case).
    - **Validates: Requirements 4.19, 4.20, 4.22**
  - [ ]* 7.6 Write named-case Corner_Validation unit tests
    - Test a duplicate tap, three nearly collinear corners, a crossed selection, a valid selection at the 30 degree rotation and 25 degree tilt limits, the precedence case where a crossed quad never reaches the pixel sampler, and the indeterminate case.
    - _Requirements: 18.15, 18.16, 18.17, 18.18, 18.22_

- [x] 8. Implement the Decoder
  - [x] 8.1 Implement Choice classification
    - In `src/decode/classifier.ts`, implement `ClassificationThresholds` and a function that maps each `choiceRegion` through the working mapping and classifies it as marked, blank, or uncertain, sampling only pixels inside the region. Record the chosen threshold values and why in the Build_Notes.
    - _Requirements: 5.1_
  - [x] 8.2 Implement row validation
    - In `src/decode/rowValidation.ts`, implement a pure function from 24 classifications to six `RowResult`s. Apply blank, `uncertain_mark`, `multiple_marks`, `marked_after_blank`, and `repeat_without_action` (only when the Instruction is determinable), the Problem_Precedence for Primary_Problem and Secondary_Problems, plain-language explanations, and diagnostics for all six rows including rows after the first blank row.
    - _Requirements: 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11, 5.15_
  - [x] 8.3 Implement `decode(image, alignmentInputs)`
    - In `src/decode/decoder.ts`, convert corners with `toWorking`, call the Aligner, classify, run row validation, set `status` valid only when no row has a Primary_Problem, build the Program (with 1-based `sourceRow`) only for a valid card, leave `program` absent for an invalid card, produce an empty Program for a blank first row, and return `rescaleMapping` as `mapping`. The function is pure, with no input-source parameter and no hidden state.
    - _Requirements: 5.12, 5.13, 5.14, 5.16, 5.17, 5.18, 7.3, 4.8_
  - [ ]* 8.4 Write the region-locality property test
    - **Property 6: Classification depends only on pixels inside the region**
    - **Validates: Requirements 5.1**
  - [ ]* 8.5 Write the row state and Program presence property test
    - **Property 7: Row state, validity, and Program presence**
    - **Validates: Requirements 5.2, 5.3, 5.16, 5.17, 5.18**
  - [ ]* 8.6 Write the Problem_Precedence property test
    - **Property 8: Problem_Precedence correctness**
    - **Validates: Requirements 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.11**
  - [ ]* 8.7 Write the clean valid row property test
    - **Property 9: Clean valid rows decode to their marked instruction**
    - **Validates: Requirements 5.10**
  - [ ]* 8.8 Write the card-reading-problem blocking property test
    - **Property 10: Any card-reading problem blocks the Interpreter** (decoder half; Milestone 1 asserts only decoder output: any row with a Primary_Problem gives status invalid and `program` absent. Interpreter-not-invoked and Run/Step assertions belong to task 17.6.)
    - **Validates: Requirements 5.12, 5.17**
  - [ ]* 8.9 Write the Decoder determinism property test
    - **Property 11: Decoder determinism**
    - **Validates: Requirements 5.13**
  - [ ]* 8.10 Write the diagnostics-retained property test
    - **Property 23: Diagnostics are retained for every row**
    - **Validates: Requirements 5.15, 5.17**
  - [ ]* 8.11 Write the transform-invariance property test
    - **Property 2: Transform-invariant Row_Content** (rotation up to 30 degrees, tilt up to 25 degrees, brightness gradient up to 40 percent, with corners from the generator's ground truth standing in for tapped corners).
    - **Validates: Requirements 3.3, 3.4, 3.5, 4.8, 4.9**
  - [ ]* 8.12 Write Decoder example and round-trip tests
    - Test blank rows, two marks in one row, an uncertain mark, a marked row after a blank row, Repeat_Previous without a preceding action, the combined case (two marked and one uncertain after a blank row giving `uncertain_mark` primary with `multiple_marks` and `marked_after_blank` secondary, identical on a second decode), a Repeat_Previous row after a blank row reporting `marked_after_blank` only, invalid-card diagnostics with no Program (two cases), valid-card Program with all diagnostics, the empty-card decode, and the layout-generated round trip.
    - _Requirements: 18.2, 18.4, 18.10, 18.12, 18.20, 18.21, 18.23_

- [x] 9. Implement the Highlighter
  - [x] 9.1 Implement `highlighter.ts`
    - Implement the pure `outlineQuad(mapping, region)`, `drawChoiceOutline` with distinct dash patterns and text labels for marked, blank, and uncertain, `drawCorners`, and `drawStartHere`. Every position comes from `CARD_LAYOUT` through `mapping.toImage`, and every coordinate is an `OriginalPoint` on a full-resolution overlay canvas.
    - _Requirements: 6.2, 6.3, 6.4, 2.5, 4.20_
  - [ ]* 9.2 Write the ground-truth alignment accuracy property test
    - **Property 3: Ground-truth alignment accuracy** (four corners and all 24 Choice centers within 5 percent of the Choice ground-truth width, using the generator's own ground truth; kept separate from the decode-equality tests).
    - **Validates: Requirements 6.10, 18.8**
  - [ ]* 9.3 Write the scale-invariance property test
    - **Property 22: Scale invariance of decoding and overlay placement** (factors 1, 0.5, and 0.25; `RowContent` equal to scale 1, overlay positions within tolerance in original pixels, `validateCorners` result unchanged, and overlay placement checked against a recording mock of the original-resolution canvas).
    - **Validates: Requirements 2.6, 18.19**

- [x] 10. Build the input flow and Diagnostic_Screen
  - [x] 10.1 Implement image loading and upload error handling
    - In `src/image/loadImage.ts`, load JPEG, PNG, and WebP files and fetched static assets into the original bitmap and then `prepareImage`. Keep the original unmodified. On an undecodable file, show a message naming the problem with photo upload and "Try a sample card" options. No network request carries image data.
    - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - [x] 10.2 Implement the Corner_Tap_Fallback component
    - In `src/ui/CornerTapFallback.tsx`, prompt for corners in the order top-left, top-right, bottom-right, bottom-left with the tap-target wording from the design, show the next corner label and the count tapped, record each tap unmodified as an `OriginalPoint`, and support undo and restart. Make every action keyboard operable. The Corner_Tap_Fallback is available for every image.
    - Implement the pointer conversion in one pure helper, `src/ui/pointerToOriginal.ts`, used by taps and the loupe (task 10.3) and nowhere else. It converts in three stages: (1) CSS/client pixels to container-relative CSS pixels using the container's bounding rect; (2) container-relative pixels to the displayed image box, accounting for `object-fit: contain` scaling and letterbox or pillarbox offsets (`scale = min(containerW / originalW, containerH / originalH)`, box size = original size times `scale`, box offset = half the leftover container space on each axis); (3) displayed image box pixels to original photo pixels by dividing by `scale`. Inputs are the client point, the container rect, the original size, and the fit mode. The output is an `OriginalPoint` or `null`.
    - Define margin behavior: a pointer or touch tap that lands in a letterbox or pillarbox margin (outside the displayed image box) returns `null`, records no corner, and shows a short "Tap on the photo" hint. Keyboard nudging (task 10.3) clamps the active corner to the photo bounds (0 to original width and height). A tap exactly on the box edge is accepted and clamped to the photo bounds.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.6, 4.7, 2.5_
  - [x] 10.3 Add keyboard nudging and the zoomed loupe
    - Move the active corner with arrow keys by 1 original pixel, or 10 with Shift, with no snapping, clamped to the photo bounds. Show a magnified loupe (about 4x) with a crosshair around the active point for pointer and touch input, positioning it with the same `pointerToOriginal` helper from task 10.2. Display only, with no change to recorded coordinates beyond the committed point. Run validation only after the user confirms the fourth corner.
    - _Requirements: 4.4, 4.7_
  - [x] 10.4 Implement the corner submission flow
    - In `src/ui/cornerFlow.ts`, call `validateCorners`. On rejection, return a plain-language retry message naming the reason (with the "Start here" corner for `wrong_start_corner`), and never call the Aligner or the Decoder. Keep the original photograph unmodified, and allow undo or restart by keyboard or pointer. On `passed`, call `decode`, and surface the non-blocking "top indicator could not be confirmed" notice when `indeterminate`.
    - _Requirements: 4.5, 4.14, 4.15, 4.16, 4.17, 4.18, 4.20, 4.21, 4.22, 5.12_
  - [x] 10.5 Implement the Diagnostic_Screen
    - In `src/ui/DiagnosticScreen.tsx`, show the original photograph at its original orientation and aspect ratio, outlines for all 24 Choices with distinct line styles and text labels, the four corner points, a six-row summary (Row_State, Instruction or Primary_Problem), the explanation and Secondary_Problems for rows with a problem, row selection that emphasizes that row's outlines, and an optional rectified Card view beside the photograph. Show it for valid and invalid cards. Label problems as card-reading problems, and label an empty card as an empty card.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.9, 5.12, 5.18_
  - [x] 10.6 Wire the first screen in `App.tsx`
    - Provide photo upload and a "Try a sample card" control on the first screen. Both feed the same `prepareImage`, Corner_Tap_Fallback, `validateCorners`, and `decode`, with no Input_Source branching below the input layer. The sample uses the bundled `sample-card.png` and the same manual alignment. Reach the Diagnostic_Screen from the first screen without scrolling on a 360 by 640 viewport. Add a link to the print-card page.
    - _Requirements: 2.1, 6.8, 6.11, 7.1, 7.2, 7.3, 7.4, 7.5, 7.11_
  - [ ]* 10.7 Write the Corner_Rejection property test and UI tests
    - **Property 5: Corner_Rejection prevents decoding and preserves the photo** (Milestone 1 assertions are limited to corner-validation and decoder behavior: a spy on `decode` shows the Decoder is not invoked on a Corner_Rejection, and the photograph reference and pixels are unchanged).
    - Also test the duplicate tap, nearly collinear, crossed, wrong-start, and indeterminate flows end to end with mocks, asserting the rejection reason, the retry message, and that the Decoder is not invoked. For a decoded invalid card, assert only that the Decoded_Card has no Program.
    - Do not assert Interpreter invocation, Run or Step state, or the empty-card message here. Those assertions are in task 17.6.
    - **Validates: Requirements 4.15, 4.16, 4.18, 4.21, 18.15, 18.16, 18.17, 18.18**
  - [ ]* 10.8 Write component tests for tapping, nudging, loupe, and the Diagnostic_Screen
    - Test tap order and prompts, undo and restart, arrow and Shift-arrow nudging, keyboard-only operation, loupe display-only behavior, outline labels and dash styles, the row selection emphasis, and the upload error message.
    - _Requirements: 2.2, 4.2, 4.3, 4.6, 4.7, 6.3, 6.5, 6.6, 6.7_
  - [ ]* 10.10 Write the pointer-to-original conversion test with a scaled, letterboxed preview
    - Unit-test `pointerToOriginal` with the container placed at a nonzero page offset (bounding rect left 20, top 100, in CSS px).
    - Letterbox case: container 360 by 400 CSS px, photo 4000 by 3000. Then `scale = 0.09`, the displayed box is 360 by 270 with a 65 px top and bottom margin. Assert that a tap at the box center gives (2000, 1500), the box top-left gives (0, 0), the box bottom-right gives (4000, 3000), and a tap at a known interior position (for example 90 px right and 100 px below the box top-left) gives (1000, about 1111) within 0.5 original pixel.
    - Margin case: assert that taps 30 px below the container top and 30 px above the container bottom (inside the letterbox margins) return `null` and record no corner, and that a tap on the exact box edge is accepted and clamped to the photo bounds.
    - Pillarbox case: container 800 by 300 CSS px, photo 3000 by 4000. Then `scale = 0.075`, the box is 225 by 300 with a 287.5 px left and right margin. Assert a tap at x = 100 returns `null`, the box center gives (1500, 2000), and a tap at a known position gives the expected original pixel within 0.5.
    - Assert that a corner recorded through the helper is the same `OriginalPoint` the Highlighter later draws at, when the preview is scaled down (round trip through the display transform).
    - _Requirements: 4.4, 2.5, 2.6_
  - [x] 10.9 Write the bundled demo pair and tap-driven decode tests (mandatory, never deferred)
    - Decode both fixtures through the single `decode()` with corners taken from each fixture's own ground truth. Assert Programs `Forward, Repeat_Previous, Forward` and `Forward, Turn_Right, Forward`, `RowContent` identical for rows 1, 3, and 4 to 6 and different only in row 2 (comparing `RowContent` only, never mappings), a separate per-photograph alignment check against its own ground truth, and identical `DecodedCard`s for the Sample_Card fetched as an asset and as an uploaded file with the same corners.
    - _Requirements: 7.2, 7.3, 7.5, 7.8, 7.9, 7.10, 11.6, 18.5_
  - [x] 10.11 Card selection home screen and visual design system
    - Milestone 1 usability fix. No ghost animation and no interpreter work. Depends on completed 10.6.
    - In `src/App.tsx`, make the home screen show two clickable sample cards that use the bundled `public/demo/sample-card.png` and `public/demo/corrected-card.png` as previews, labeled "Original card — Forward, Repeat Previous, Forward" and "Corrected card — Forward, Turn Right, Forward".
    - Make each preview plus its label one accessible button, operable by click, tap, Enter, and Space. Choosing a card opens its image, shows the card's name on the following screens, and states the next action.
    - Keep "Upload your own photo" and "Print a blank card" easy to find on the home screen. Going back from a card lets the user choose either card again.
    - Samples and uploads use the same `loadImageFromBlob`, `prepareImage`, `CornerTapFallback`, `submitCorners`, and `decode` path, with no Input_Source branching below the input layer. Add the corrected-card URL builder next to `sampleCardUrl`.
    - Apply a haunted-classroom-worksheet visual design (global stylesheet or CSS module, plus `index.html` font setup): warm paper background, dark ink text, one deep-plum accent, a distinctive serif heading, readable sans-serif controls, card previews as the main visual, a comfortable max width, and one clear primary action per screen instead of clusters of identical outlined buttons.
    - Remove the duplicate "Print the card" heading in `src/card/CardPrinter.tsx` and `src/App.tsx`.
    - Preserve visible focus indicators, text contrast of at least 4.5:1, focus indicator contrast of at least 3:1, and the black-and-white, single-page printable worksheet.
    - _Requirements: 2.1, 6.8, 7.1, 7.2, 7.3, 7.4, 7.5, 7.11, 16.1, 16.7, 17.3_
  - [x] 10.12 Fix the corner-selection flow
    - Depends on 10.11. Inspect `src/App.tsx`, `src/ui/CornerTapFallback.tsx`, and `src/ui/cornerFlow.ts` before changing them.
    - Show one short instruction at a time, for example "1 of 4 · Tap the top-left marker". Draw a numbered marker on the photo immediately after each tap. When all four corners are placed, make "Read card" the obvious primary action.
    - Fix the keyboard bug: after a corner is placed, the user moves a separate cursor to the next corner without moving the saved one. Keep an explicit way to adjust a saved point (select a saved corner, then nudge it). Keep Undo and Start over.
    - Pass the wrong-start `startFrom` result through `src/App.tsx` and draw "Start here" on the photo with `drawStartHere`. Clear the stale error and its marker when the user retries by undo, start over, or a new tap. Preserve the photo on every error.
    - Layout: on desktop show the photo beside the instructions. At 360 by 640 stack them so the current instruction and the next action stay easy to reach.
    - Keep the keyboard and non-color-only requirements: every action is keyboard operable, and state uses text labels and distinct dash patterns.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.6, 4.7, 4.14, 4.15, 4.16, 4.17, 4.20, 4.21, 16.1_
  - [x] 10.13 Redesign the results screen
    - Depends on 10.12. Edit `src/ui/DiagnosticScreen.tsx` and `src/App.tsx`.
    - Lead with the decoded program and any row that needs attention. Keep the six-row details and all 24 Choice outlines available.
    - Show which card or photo is open.
    - Desktop: photo beside results. At 360 by 640: stacked.
    - One clear primary action (for example "Choose another card"), with "Re-tap corners" as a secondary action.
    - Make original-versus-corrected comparison easy: switch to the other sample from the results screen, with the row 2 change visible.
    - Keep outline labels with distinct dash patterns and no color-only state.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.9, 7.2, 7.3, 7.8, 16.1_
  - [x] 10.14 Regression tests, browser verification, and build notes
    - Depends on 10.13.
    - Add `jsdom` and `@testing-library/react` as dev dependencies (plus `@testing-library/user-event` and `@testing-library/jest-dom` if needed) and configure Vitest for jsdom component tests. Record the added dependencies in `BUILD_NOTES.md`.
    - Add component regression tests (under `src/` next to the components, for example `src/App.flow.test.tsx` and `src/ui/CornerTapFallback.test.tsx`) for: sample card buttons by click and by Enter; keyboard-only placement of four distinct corners, undo of one, replacing it, and reaching results; the separate cursor not moving a saved corner; explicit adjustment of a saved corner; "Start here" drawn on wrong-start and cleared on retry; an error preserving the photo; cancelling the file picker; and reselecting the same file. Property tests, if any, use `pbtParams()`.
    - Run browser verification against the running app, in an agent-executable way only if a browser automation tool is available. Otherwise record these checks as "not performed" in `BUILD_NOTES.md`. Checks: both sample previews; a valid uploaded image; cancel file picker; reselect same file; four-corner selection; wrong starting corner and retry; switching original to corrected (only row 2 changes); desktop and 360 by 640 layouts; print preview for clipping and extra pages. Acceptance: from home, select either sample, identify which card is open, align it, and read the correct three instructions; choose the other sample and see only row 2 changed. Do this once with a pointer and once with the keyboard. Capture before and after screenshots if supported.
    - Run typecheck, `npm test`, and `npm run build`.
    - Update `BUILD_NOTES.md`: replace the stale "no tests exist" generated-image entry, keep generated-image and real-camera results in separate sections, report which browser checks were actually performed and what remains unverified, and never record invented results.
    - Do not execute or alter task 13 (user-owned). It stays pending.
    - _Requirements: 2.1, 2.2, 4.2, 4.3, 4.6, 4.7, 4.15, 4.16, 6.3, 6.5, 7.2, 7.3, 18.6, 18.7, 19.5_
  - [x] 10.15 Reproduce the demo mistake and the scanner cases through the user's upload path (no detector or classifier fixes in this task)
    - **Note:** src/decode/findMarkers.ts ('Find markers and read card') and the answer-grid tap recovery (tapsEncloseGrid, in App.tsx) already exist; they were added outside this task plan. These tasks test and harden them. Tasks 20.x stay open for their remaining Milestone 4 scope.
    - Milestone 1 scanner hardening. No ghost animation and no interpreter work. Depends on completed 10.14.
    - Extract the read decisions in `src/App.tsx` (`readWithMarkers` and the recovery inside `onCorners`) into a pure `src/ui/readCard.ts` with no behavior change, and have `App.tsx` call it. Existing tests stay green.
    - Add `src/testing/photoVariants.ts`. Derive each variant from the actual bundled PNG pixels (`public/demo/sample-card.png` and `public/demo/corrected-card.png`, decoded with the local PNG decoder in `src/testing/pngDecoder.ts`) by a known transform, and transform that image's `.truth.json` points with the same transform.
    - Encode each variant with the local PNG encoder (`src/testing/pngEncoder.ts`) and pass the bytes as a `File` through `loadImageFromFile` (browser decoding stubbed as in `src/decode/demoPair.test.ts`), then through `readCard`, `validateCorners`, and `decode`. No filename or expected answer reaches `findMarkers`, `validateCorners`, or `decode`.
    - Add `src/decode/scannerCases.test.ts` with this case matrix (both PNGs unless noted). For each case, write down the failure it is designed to catch:
      - C1: unchanged upload; also the corrected bytes uploaded under the file name `sample-card.png` (catches a broken shared path and any filename or answer coupling).
      - C2: downscaled to 400 px on the longer side (size floors in detection, too few sampled pixels per Choice, scale rounding).
      - C3: upscaled about 2.5x and embedded off-center in a 4032 x 3024 frame (original-to-working scale bugs, detector subsampling precision, overlays at full resolution).
      - C4: rotated 30 degrees in-plane, with the exposed background filled in a light desk gray (axis-aligned squareness or fill tests that reject rotated markers, outer-corner selection).
      - C5: a quarter turn, 90 degrees clockwise (corner order and top-indicator orientation).
      - C6: dim, uneven light, with exposure 0.45 times the pixel values combined with a 40 percent gradient (a fixed darkness threshold in detection, the default paper level of 255 in the top-indicator check, and no false flags on blank Choices).
      - C7: one marker fully cut off by cropping (detection must refuse, and the recovery action must be achievable).
      - C8: one marker partly cut off, with the crop line through the marker so its outer corner is outside the photo (a truncated square silently used, which shifts the overlays).
      - C9: the demo mistake on C1, C4, and C6, as four taps at the outer corners of the Answer_Grid in TL, TR, BR, BL order, computed from the transformed truth, with fixed offsets of about 1 mm (recovery that depends on the decode or validation outcome; recovered overlays checked as 4 corners plus 24 Choice centers within 5 percent of Choice width).
      - C10: a faint mark, as light shading at about 80 percent of paper luminance painted across the row 4 Forward Choice through the truth homography, on C1 and C6, plus a firm partial scribble across 40 percent of the Choice width. Run it with correct taps, with Find markers, and with the C9 grid taps (catches faint marks read as blank, and a recovery that hides a real card problem).
    - Assertions: the Find markers outcome; Row_Content equal to that of the unchanged image; the 4 corners and 24 Choice centers within 5 percent of Choice width, in original pixels; the correct Program for valid cases; `uncertain_mark` on row 4 for C10; no alignment produced for C7 and C8.
    - Reproduce only. Mark each case that fails today with `it.fails` and a comment naming the observed failure. Record in `BUILD_NOTES.md` a table: case, what it catches, observed result with numbers.
    - Also reproduce the demo mistake in a real browser (headless Chrome via `playwright-core` from a temp folder outside the repo) at 360 x 640 with touch emulation, on the bundled cards and on the C4 and C6 variants from `src/testing/photoVariants.ts`. Save screenshots to `docs/screenshots/before-scanner/`. Record only observed results.
    - _Requirements: 3.1, 3.3, 3.5, 3.12, 4.23, 4.25, 5.19, 7.3, 18.24, 18.25_
  - [-] 10.16 Fix the reproduced detection, alignment, and classification failures
    - Depends on 10.15.
    - Fix only what 10.15 reproduced, in `src/decode/findMarkers.ts`, `src/decode/cornerValidation.ts`, `src/decode/classifier.ts`, `src/image/sampling.ts`, or `src/ui/readCard.ts`. Candidate causes to confirm against the reproduction, not to assume:
      - a fixed absolute darkness threshold in `findMarkers`
      - an axis-aligned bounding-box fill test (a square rotated 30 degrees fills only about 0.54 of its box, under the 0.55 limit)
      - components that touch the photo edge being accepted
      - the top-indicator check using a default paper luminance of 255
      - the recovery running only when the top indicator is indeterminate and the decode is invalid, so grid taps that are rejected as a wrong start, or that decode to a valid-looking card, are not recovered
      - faint shading below the per-pixel threshold being classified blank
    - Keep:
      - the single `decode(image, alignmentInputs)` contract, and one path for all Input_Sources
      - no filenames or expected answers in any decision
      - detected corners still go through `validateCorners` before `decode`, and a rejected corner set never reaches `decode` (Requirement 4.15)
      - recovery only under Requirement 4.23, and never otherwise (Requirement 4.24)
    - Turn each `it.fails` into a passing `it`. Run the full suite. Record each case's result before and after, with numbers, in `BUILD_NOTES.md`.
    - _Requirements: 3.1, 3.2, 3.3, 3.5, 3.6, 3.8, 3.11, 3.12, 4.15, 4.23, 4.24, 4.25, 5.4, 5.13, 5.19, 7.3_
  - [ ] 10.17 Give a missing marker one clear recovery action, and keep one primary action on the corner screen
    - Depends on 10.16.
    - Have the detector (`src/decode/findMarkers.ts`) or `src/ui/readCard.ts` report why detection failed: a marker cut off by the photo edge (name the corner when it can be determined, for example from the other three markers), or not found.
    - Cut off: on the corner screen in `src/App.tsx`, show one plain-language message, stating that all four black squares must be in view, and one primary action, "Choose another photo" (opens the file input; phones offer the camera). Never ask the user to tap a square that is outside the photo.
    - Not found: one message, and the primary action becomes tapping the four black squares by hand (Corner_Tap_Fallback).
    - Demote "Find markers and read card" after it fails, and once the user starts tapping, so only one primary-styled action shows at a time.
    - After a grid-tap recovery: one notice, and the detected corners drawn on the photo.
    - Add jsdom component tests (for example in `src/App.flow.test.tsx`):
      - a cut-off-marker upload shows the message and exactly one primary-styled action, and following it opens the file input
      - the not-found case makes tapping the primary action
      - grid-tap recovery shows the notice and draws the corners at the detected markers
      - a faint mark is still flagged (row 4, Needs attention) after a recovery
    - _Requirements: 3.7, 3.9, 3.10, 4.1, 4.23, 4.24, 5.19, 16.1_
  - [ ] 10.18 Browser verification at 360 x 640, full checks, and build notes
    - Depends on 10.17.
    - Use headless Chrome via `playwright-core` from a temp folder outside the repo, at 360 x 640 with touch emulation, against `npm run preview` of the production build. Check:
      - select each sample, then Find markers and read the card
      - the grid-tap mistake, then the recovery, then all 24 overlays on the boxes (screenshot plus a pixel or position check)
      - a wrong start, then "Start here", then a retry
      - uploading the C7 cut-off variant (from `src/testing/photoVariants.ts`), then the one recovery action, then following it
      - uploading the C10 faint-mark variant, which is flagged
    - Do a quick desktop sanity check of the same flows at 1280 x 800. Save screenshots to `docs/screenshots/after-scanner/`.
    - Run `npm run typecheck`, `npm test`, and `npm run build`.
    - Update `BUILD_NOTES.md` with:
      - the case table (what each catches; passed and failed, before and after)
      - the browser checks actually performed (viewport, input method, server)
      - what still needs a physical phone photo (real pencil and faint marks, glare, focus blur, real perspective and paper texture, phone JPEG or HEIC and EXIF orientation, a real cut-off marker)
      - that `findMarkers` predates this task plan, if git history shows it
    - Never invent results. Task 13 stays pending.
    - _Requirements: 3.9, 3.10, 4.23, 4.25, 5.19, 18.6, 18.7, 18.24, 18.25, 19.5_

- [x] 11. Verify the test hook with a real edit
  - Make a real, harmless edit (for example a comment change) to a file under `src/decode/` while Kiro is open and the hook is enabled. Observe whether the hook fires and what it reports.
  - Record in `BUILD_NOTES.md` the file edited, the command the hook ran, and the observed result. If the hook did not fire or failed, record that as a failure and fix the hook file against the installed Kiro version's format. Do not write a result that was not observed.
  - Revert the edit if it is not otherwise needed.
  - _Requirements: 19.3, 19.4, 19.5, 19.7_

- [x] 12. Checkpoint - Milestone 1 automated tests
  - Run `npm test` and `npm run build`. Ensure all tests pass, ask the user if questions arise.
  - Record the commands and the generated-image results in the Build_Notes, in the generated-image section only.
  - _Requirements: 18.6, 18.7, 19.5_

- [ ] 13. USER-OWNED STOP: physical photo test of the manual scanner (not agent-executable)
  - **Stop here. Do not start Milestone 2 until the user reports the result.**
  - The user prints the card (task 4.2), shades several rows with a pencil, photographs it with a phone, uploads the photo, taps the four corners (using nudging and the loupe as needed), and checks the Diagnostic_Screen for correct Row_States and mark overlays on all 24 regions.
  - **Pass condition:** ONE successful real phone photo is enough. "Successful" means the card decodes to the Row_States the user shaded and the overlays land correctly on all 24 Choice regions of that photo. A laptop or webcam photo is not required here. The physical webcam check is done only in task 23.
  - The agent MUST NOT run this, simulate it, or write its results. The agent only waits for the user's report, then records the user's stated results and any failures in the real-camera section of the Build_Notes, and fixes the problems found before continuing.
  - Mark this item "not yet done" in the Build_Notes until the user confirms.
  - _Requirements: 6.11, 18.7, 19.8_

- [ ] 14. Implement the Maze and Interpreter (Milestone 2, tests before animation)
  - [ ] 14.1 Implement `maze.ts`
    - Define `MAZE` with start (1,3) facing north, floor at (1,2), wall at (1,1), exit at (2,2), every other tile and every out-of-grid coordinate a wall, plus `describeMaze` returning tiles, start, and start heading. Add the `StepRecord`, `Outcome`, and `ExecutionTrace` types.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5_
  - [ ] 14.2 Implement `run(program, maze)` in `src/interpreter/interpreter.ts`
    - Implement Forward, Turn_Left, Turn_Right, and Repeat_Previous (including the supplying row resolved to the earliest non-repeat row), collision stop, exit stop, attempted tile `null` for turns, and no reads of images or the Decoder.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.10, 8.11, 8.12, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_
  - [ ] 14.3 Write the demo outcome trace tests (kept non-optional so they exist before any Ghost animation code)
    - Test Forward, Repeat_Previous, Forward: first record row 1 (1,3) to (1,2) north, moved; second record row 2 supplied by row 1, attempted (1,1), position (1,2) both sides, collision; exactly two records. Test Forward, Turn_Right, Forward: second record north to east, attempted none, turned; third record (1,2) to (2,2), attempted (2,2), exit_reached.
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.7_
  - [ ]* 14.4 Write the instruction semantics property test
    - **Property 13: Instruction semantics** (add `headingArbitrary`, `programArbitrary`, and `mazeArbitrary` to `src/testing/arbitraries.ts`).
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7**
  - [ ]* 14.5 Write the Interpreter determinism property test
    - **Property 14: Interpreter determinism**
    - **Validates: Requirements 8.8**
  - [ ]* 14.6 Write the four-right-turns property test
    - **Property 15: Four right turns is a heading identity**
    - **Validates: Requirements 8.9**
  - [ ]* 14.7 Write the tile-independent turns property test and wall-facing examples
    - **Property 16: Turns are tile-independent**
    - Also add concrete examples for Turn_Right and Turn_Left while facing a wall and facing the Maze boundary.
    - **Validates: Requirements 8.10, 8.11, 8.12, 18.9**
  - [ ]* 14.8 Write the repeat attribution property test
    - **Property 17: Repeat attribution resolves to the earliest non-repeat row**
    - **Validates: Requirements 9.3, 9.5**

- [ ] 15. Print the maze and exercise on the worksheet
  - [ ] 15.1 Extend `renderWorksheet` with the maze, start information, and Predict_Run_Fix
    - Render the printed maze from `describeMaze(MAZE)` (floor, wall, exit, with column and row labels), the Ghost start tile and direction as a text label and an arrow from the Maze data, and the three-step Predict_Run_Fix exercise, each inside its Worksheet-only region outside the Scan_Area and every Choice region. No second copy of the maze.
    - _Requirements: 1.12, 10.6, 10.7, 10.8, 10.9, 10.11_
  - [ ]* 15.2 Write the printed maze derivation property test
    - **Property 18: Printed maze is a pure derivation of the Maze data structure** (including a test that changing the Maze changes the printed representation).
    - **Validates: Requirements 10.4, 10.9, 10.10, 18.11**
  - [ ]* 15.3 Extend the worksheet geometry test with the maze and exercise regions
    - **Property 12: Layout-derived printing and worksheet geometry** (printed regions do not intersect the Scan_Area or any Choice region, and the full page still fits A4 and US Letter).
    - **Validates: Requirements 1.12, 10.11, 17.4**

- [ ] 16. Checkpoint - Milestone 2
  - Ensure all tests pass, ask the user if questions arise.
  - Confirm the demo trace tests (task 14.3) exist and pass, and that no Ghost animation code exists yet. Record results in the Build_Notes.
  - _Requirements: 11.7, 18.14_

- [ ] 17. Implement gating, playback state, and the Debugger (Milestone 3)
  - [ ] 17.1 Implement `cardGate.ts`
    - Implement `hasInstructions` and `isEmptyCard` as the single definition, and the gating that disables Run and Step for an invalid or empty card, calls `run(card.program, MAZE)` only when `hasInstructions` is true, and selects the card-reading-problem label or the empty-card message ("This card has no instructions").
    - _Requirements: 5.12, 5.17, 5.18, 13.7_
  - [ ] 17.2 Implement the playback state
    - In `src/ui/playback.ts`, hold the precomputed `ExecutionTrace` and a `currentIndex`. Step advances one record, Run advances through the remaining records, Reset returns to the start and keeps the Decoded_Card and photograph. Disable Step and Run when the trace is complete and keep Reset enabled. No behavior is recomputed from the Maze.
    - _Requirements: 13.2, 13.3, 13.4, 13.5, 13.6, 13.8_
  - [ ] 17.3 Implement the Debugger text
    - In `src/ui/Debugger.tsx`, produce one sentence for a collision that states which row was executed and what blocked the Ghost, without naming an Instruction that would resolve it. Show "the Ghost escaped" for exit_reached, no collision label for turned, and a collision label that differs from the card-reading-problem label.
    - _Requirements: 14.3, 14.4, 14.6, 14.7, 14.8_
  - [ ]* 17.4 Write the Step/Run equivalence property test
    - **Property 19: Step/Run equivalence**
    - **Validates: Requirements 13.5**
  - [ ]* 17.5 Write the collision message property test
    - **Property 20: Collision messages never name a resolving instruction**
    - **Validates: Requirements 14.4**
  - [ ]* 17.6 Write gating tests
    - This task owns every playback-gating and interpreter-spy assertion (moved out of Milestone 1).
    - With a spy on `run`, test that the Interpreter is not invoked for an invalid card (any Primary_Problem), not invoked after a Corner_Rejection, and not invoked for an empty card; and that `run` is invoked exactly once with `card.program` and `MAZE` for a valid card with instructions.
    - Test that Run and Step are disabled for an invalid card and for an empty card, and that an invalid card shows the card-reading-problem label.
    - Test that an empty card shows the empty-card message ("This card has no instructions") with neither the card-reading-problem nor the collision label.
    - Test that Reset keeps the Decoded_Card and photograph.
    - _Requirements: 4.15, 5.12, 5.17, 5.18, 13.4, 13.7, 18.22, 18.23_

- [ ] 18. Build the Desk_View and rescan loop
  - [ ] 18.1 Implement the Maze view
    - Render the Maze with four silhouettes (Ghost, wall, exit, current-instruction marker) that are distinguishable in grayscale, a warm paper background, dark ink, and one accent color. Show the "Blocked" label on the attempted tile of a collision.
    - _Requirements: 12.3, 12.4, 14.1_
  - [ ] 18.2 Extend the Highlighter for the debugger
    - Add the pencil-circling ring around the source Mark, and a second labeled highlight for the supplying Mark when a step comes from Repeat_Previous, each with a text label.
    - _Requirements: 12.5, 12.6, 14.2_
  - [ ] 18.3 Implement `DeskView.tsx` with controls and animation
    - Lay out the photograph and Maze side by side at 900 px width or more, and stacked below that with the current-instruction panel visible without scrolling. Add Run, Step, and Reset, a text label for the current Instruction, and Ghost movement driven only from the trace and `currentIndex`.
    - _Requirements: 12.1, 12.2, 12.7, 13.1, 13.2, 13.3, 13.4, 13.6, 13.8_
  - [ ] 18.4 Implement rescan, "Try the corrected card", and return to Diagnostic, and wire them into `App.tsx`
    - A new image from any Input_Source replaces the Decoded_Card, Program, Execution_Trace, and photograph, resets the Ghost, and discards the previous highlights. Add a control to return to the Diagnostic_Screen for the same photograph without rescanning. After the Sample_Card run ends in a collision, show "Try the corrected card", which loads `corrected-card.png` through the same prepare, tap, validate, and decode path.
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8_
  - [ ] 18.5 Write the integration test for the full bundled demo sequence (mandatory, never deferred)
    - With mocked taps from each fixture's ground truth: scan the sample, run, collision on tile (1,1) with the row 2 Repeat_Previous Mark and the row 1 Forward Mark highlighted, "Try the corrected card", run, Ghost at (2,2), and the escaped message. Also test that a rescan discards old highlights.
    - _Requirements: 14.5, 14.6, 15.3, 15.5, 15.6, 15.7, 15.8_

- [ ] 19. Checkpoint - Milestone 3
  - Ensure all tests pass, ask the user if questions arise.
  - Record results in the Build_Notes. Milestone 4 starts only after the user accepts Milestone 3.
  - _Requirements: 18.14_

- [ ] 20. Implement automatic Corner_Marker alignment (Milestone 4)
  - [ ] 20.1 Implement the Corner_Marker detector
    - In `src/decode/markerDetector.ts`, find the four solid black marker squares in the Working_Image and return the outer corner of each (never the centroid), as `OriginalPoint`s, in the same `AlignmentInputs` shape the tapped corners use.
    - _Requirements: 3.1, 3.2_
  - [ ] 20.2 Implement orientation and failure handling
    - Orient the detected markers using the Top_Indicator so Card_Coordinates match the printed orientation, and report a not-found result when fewer than four markers are found.
    - _Requirements: 3.6, 3.7_
  - [ ] 20.3 Integrate automatic alignment into the input flow
    - Try automatic alignment first for every Input_Source. When it fails, show "corners were not found" and offer the Corner_Tap_Fallback. Keep the Corner_Tap_Fallback available even when automatic alignment succeeds. Detected corners go through the same `validateCorners`-equivalent checks and the same `decode()`.
    - _Requirements: 3.1, 3.7, 4.1, 4.8_
  - [ ]* 20.4 Write detector tests
    - Extend **Property 2: Transform-invariant Row_Content** with simulated automatic detection, and extend **Property 3: Ground-truth alignment accuracy** with detected corners.
    - **Validates: Requirements 3.3, 3.4, 3.5, 3.6, 3.8, 4.8**
  - [ ]* 20.5 Write the fallback flow tests
    - Test that detection failure shows the corners-not-found message with the tap fallback offered, and that the tap fallback is available after a successful detection.
    - _Requirements: 3.7, 4.1_

- [ ] 21. Implement webcam snapshot (Milestone 4)
  - [ ] 21.1 Implement the webcam capture module
    - Request the camera, expose a live preview stream and a capture function that grabs one still at the delivered resolution, and always stop the stream on capture or when leaving the mode.
    - _Requirements: 21.1, 21.2, 21.4_
  - [ ] 21.2 Add the webcam UI and wire it into `App.tsx`
    - Add the webcam option, preview, and capture control. A captured frame goes through the same `prepareImage`, alignment flow, and `decode()` as an upload. When permission is denied or no camera exists, show that the camera is unavailable, with photo upload and "Try a sample card" controls.
    - _Requirements: 21.1, 21.2, 21.3, 21.5_
  - [ ]* 21.3 Write webcam tests
    - Mock-based tests: permission denied and no camera messaging, stream stop on capture and on exit, and that a webcam-style frame of the Sample_Card decoded with the same Alignment_Inputs as an uploaded file gives identical Decoded_Cards.
    - _Requirements: 21.3, 21.4, 21.5, 18.13_

- [ ] 22. Checkpoint - Milestone 4 automated tests
  - Ensure all tests pass, ask the user if questions arise.
  - Record results in the Build_Notes.
  - _Requirements: 18.14_

- [ ] 23. USER-OWNED: physical webcam and automatic-alignment test (not agent-executable)
  - The user tests the webcam capture and automatic alignment on their own laptop with a printed, shaded card, including a deliberate failure (covering a corner marker) to see the fallback.
  - The agent MUST NOT run or simulate this, and MUST NOT write results. The agent records only what the user reports, in the real-camera section of the Build_Notes. Keep the item "not yet done" until the user confirms.
  - _Requirements: 18.7, 19.8_

- [ ] 24. Accessibility and motion (Milestone 5)
  - [ ] 24.1 Implement keyboard operation, focus indicators, and contrast
    - Ensure every control (Corner_Tap_Fallback, Run, Step, Reset, webcam capture, sample card, "Try the corrected card") works by keyboard alone, every focusable element has a focus indicator of at least 3:1 contrast, body text has at least 4.5:1 contrast, and every classification, outcome, and highlight has a text label in addition to color.
    - _Requirements: 16.1, 16.2, 16.3, 16.7_
  - [ ] 24.2 Implement reduced-motion handling
    - Under `prefers-reduced-motion`, replace Ghost movement and the pencil-ring animation with an immediate state change.
    - _Requirements: 16.4_
  - [ ] 24.3 Add the ARIA live region and text alternatives
    - Announce each Step_Record description in an ARIA live region when the current step changes. Provide text alternatives for the photograph, Maze, and Card that state the current Program rows and the Ghost position.
    - _Requirements: 16.5, 16.6_
  - [ ]* 24.4 Write accessibility tests
    - Test keyboard-only flows, the live region text, text alternatives, the reduced-motion fallback, and computed contrast ratios for body text and focus indicators.
    - _Requirements: 16.1, 16.2, 16.4, 16.5, 16.6, 16.7_

- [ ] 25. Print stylesheet (Milestone 5)
  - [ ] 25.1 Finish the print stylesheet
    - Print only the Worksheet (Card, printed maze, Ghost start information, Predict_Run_Fix), with navigation, controls, and decorative backgrounds omitted, on one page on A4 and US Letter, with all four Corner_Markers inside the printable area.
    - _Requirements: 17.1, 17.2, 17.3, 17.4_
  - [ ]* 25.2 Write print tests
    - Test that the print rules hide app chrome and that the worksheet fits both page sizes (extending the printer geometry tests).
    - _Requirements: 17.1, 17.2, 17.4_

- [ ] 26. Test suite audit and Build_Notes completion
  - [ ] 26.1 Audit the test suite
    - This is the audit at which any deferred optional tests must exist and pass. Tasks 10.9, 14.3, and 18.5 must already exist and pass before this point, and are never deferred to the audit.
    - Confirm `npm test` runs every test with a single command and no network access, that each of Properties 1 to 23 has a test annotated with its property number and requirement references (list any missing ones), and that each test lives in the milestone that delivered its behavior. Add any missing test.
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.5, 18.6, 18.14_
  - [ ] 26.2 Complete the Build_Notes
    - Ensure the notes contain actual decisions, commands, results, and failures; generated-image and real-camera results in separate sections; the hook verification entry from task 11; and every physical test or recording item marked "not yet done" unless the user has reported completion.
    - _Requirements: 18.7, 19.4, 19.5, 19.7, 19.8_

- [ ] 27. Documentation and packaging
  - [ ] 27.1 Write the README
    - Include what the app is, the printable worksheet (printed maze and Predict_Run_Fix), the 60-second judge walkthrough using only the bundled Demo_Card_Pair with no printer and no camera (scan the sample card, ghost hits a wall, responsible mark highlighted, "Try the corrected card", ghost escapes), how to replace the two Demo_Card_Pair files with real photographs of the same physical card before and after changing only row 2, the list of items that still need the developer's physical test or recording, and any third-party alignment dependency with name, version, and license (none expected). Do not include a deployment URL.
    - _Requirements: 7.7, 20.2, 20.5, 20.6, 20.7, 20.9, 20.10_
  - [ ] 27.2 Add Vercel deployment instructions and verify the production build
    - Document the Vercel steps for the static `dist/` output (build command `npm run build`, output directory `dist`) in the README. Run `npm run build` and confirm it produces static files with no backend, account, API key, or paid service.
    - _Requirements: 20.3, 20.4_
  - [ ] 27.3 Draft the Kiro usage write-up from the Build_Notes
    - Create a short write-up that describes only the Kiro features the Build_Notes show were used (spec, steering, hook, and anything else actually recorded), with no invented feedback, results, or URLs.
    - _Requirements: 19.6, 19.7, 20.8_
  - [ ] 27.4 Final repository check
    - Confirm `.kiro/` is tracked and not git-ignored, the root `LICENSE` is MIT, no secrets or deployment URLs were added, and the README matches the actual commands.
    - _Requirements: 19.1, 20.1, 20.7_

- [ ] 28. USER-OWNED: real photographs, pre-deployment gate, deployment, and post-deployment check (not agent-executable)
  - **Step 1, real photographs:** the user photographs the same physical card before and after changing only row 2, replaces `public/demo/sample-card.png` and `public/demo/corrected-card.png`, and hand-annotates and stores Ground_Truth_Positions for them.
  - **Step 2, pre-deployment gate (all required before deploying):** (a) run the real-photo pair: with the replaced pair, `npm test` passes, including tasks 10.9 and 18.5 using the user's own Ground_Truth_Positions. (b) The user performs the full walkthrough (scan the sample card, the Ghost hits a wall, the responsible mark is highlighted, "Try the corrected card", the Ghost escapes) in a local build. (c) Run the production build (`npm run build`) again after the photos were replaced, and confirm it succeeds. The agent may run (a) and (c) after the user has replaced the files. The agent must not claim (b) or record its result unless the user reports it.
  - **Step 3, deployment:** the user records any demo video, deploys to Vercel, and supplies the deployment URL.
  - **Step 4, post-deployment check:** the user verifies the full walkthrough once more on the deployed URL and reports the result. The agent records only what the user reports.
  - The agent MUST NOT create, simulate, or claim any of these, and MUST NOT invent a URL or a result. After the user supplies them, the agent may update the README and Build_Notes with only what the user provides. Keep each step "not yet done" until the user confirms.
  - _Requirements: 7.6, 7.7, 19.8, 20.6, 20.7_

- [ ] 29. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.
  - Report which user-owned items (tasks 13, 23, 28, including the pre-deployment gate and the post-deployment check) remain "not yet done".

## Notes

- Tasks marked with `*` are optional and can be deferred until the final audit (task 26.1). Tasks 14.3, 10.9, and 18.5 are not optional and are never deferred. Task 14.3 is not optional because Requirement 11.7 requires those tests before any Ghost animation code.
- Each task references specific requirements for traceability. Property tests reference design property numbers.
- USER-OWNED tasks (13, 23, 28) cannot be done by an agent. They are included so the plan stops at the right places, and they stay "not yet done" until the user reports otherwise.
- Checkpoints ensure incremental validation.
- Property tests validate universal correctness properties. Unit tests validate specific examples and edge cases.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4", "1.5", "2.1"] },
    { "id": 2, "tasks": ["2.2", "3.1", "5.1", "7.1"] },
    { "id": 3, "tasks": ["3.2", "4.1", "5.2", "5.3", "6.1", "7.2", "8.1", "8.2"] },
    { "id": 4, "tasks": ["4.2", "4.3", "6.2", "6.3", "6.4", "7.3", "8.3", "9.1", "10.1"] },
    { "id": 5, "tasks": ["7.4", "7.5", "7.6", "8.4", "8.5", "8.6", "8.7", "8.8", "8.9", "8.10", "8.11", "8.12", "9.2", "9.3", "10.2", "10.4", "10.5"] },
    { "id": 6, "tasks": ["10.3", "10.6"] },
    { "id": 7, "tasks": ["10.7", "10.8", "10.9", "10.10"] },
    { "id": 8, "tasks": ["10.11"] },
    { "id": 9, "tasks": ["10.12"] },
    { "id": 10, "tasks": ["10.13"] },
    { "id": 11, "tasks": ["10.14"] },
    { "id": 12, "tasks": ["10.15"] },
    { "id": 13, "tasks": ["10.16"] },
    { "id": 14, "tasks": ["10.17"] },
    { "id": 15, "tasks": ["10.18"] },
    { "id": 16, "tasks": ["11"] },
    { "id": 17, "tasks": ["12"] },
    { "id": 18, "tasks": ["13"] },
    { "id": 19, "tasks": ["14.1"] },
    { "id": 20, "tasks": ["14.2", "15.1"] },
    { "id": 21, "tasks": ["14.3", "14.4", "14.5", "14.6", "14.7", "14.8", "15.2", "15.3"] },
    { "id": 22, "tasks": ["16"] },
    { "id": 23, "tasks": ["17.1", "17.2", "17.3", "18.1", "18.2"] },
    { "id": 24, "tasks": ["17.4", "17.5", "17.6", "18.3"] },
    { "id": 25, "tasks": ["18.4"] },
    { "id": 26, "tasks": ["18.5"] },
    { "id": 27, "tasks": ["19"] },
    { "id": 28, "tasks": ["20.1", "21.1"] },
    { "id": 29, "tasks": ["20.2", "21.2"] },
    { "id": 30, "tasks": ["20.3", "21.3"] },
    { "id": 31, "tasks": ["20.4", "20.5"] },
    { "id": 32, "tasks": ["22"] },
    { "id": 33, "tasks": ["23"] },
    { "id": 34, "tasks": ["24.1", "25.1"] },
    { "id": 35, "tasks": ["24.2", "24.3"] },
    { "id": 36, "tasks": ["24.4", "25.2"] },
    { "id": 37, "tasks": ["26.1", "26.2"] },
    { "id": 38, "tasks": ["27.1", "27.2", "27.3"] },
    { "id": 39, "tasks": ["27.4"] },
    { "id": 40, "tasks": ["28"] },
    { "id": 41, "tasks": ["29"] }
  ]
}
```
