# Build Notes

Only observed results are recorded here. Nothing is invented.

## Decisions

- Stack: React 18.3.1, Vite 8.4.0, TypeScript 7.0.2 (strict, plus `noUncheckedIndexedAccess`), Vitest 5.1.2, fast-check 4.11.0 (versions as resolved by `npm install` at scaffolding time).
- `npm test` = `vitest run` with `passWithNoTests: true`, so it exits 0 before any tests exist.
- `npm run build` = `vite build`. Extra script `npm run typecheck` = `tsc --noEmit` (Vite does not type-check).
- Shared PBT helper `src/testing/pbt.ts`: seed `20260101`, `numRuns` never below 100 (`pbtParams()`).
- License: MIT, holder "Ronak Sharma", year 2026 (as the user specified).
- Steering doc: `.kiro/steering/ghost-in-the-cards.md` (inclusion: always).
- Hook format (task 1.4). Installed Kiro version: 1.5.49 (from `resources/app/package.json`).
  - Source: the JSON schema bundled with the installed Kiro agent extension (`extensions/kiro.kiro-agent/extension-resources/hook.json`) and the extension code (`dist/extension.js`), which lists `*.kiro.hook` files in `.kiro/hooks/`. No pre-existing hook files existed in this workspace to copy.
  - Format used: `.kiro/hooks/<name>.kiro.hook`, JSON with `name`, `description`, `version`, `enabled`, `when` (`type: fileEdited`, `pattern`), and `then` (`type: askAgent`, `prompt`). The schema allows only `askAgent` and `alert` actions, so the hook asks the agent to run `npm test`; it does not run a shell command directly.
  - Uncertainty: the schema defines `pattern` as a single string. Whether a comma-separated list of globs (as I used) is honored was NOT confirmed from the schema. Task 11 must verify it.
  - The Kiro agent session tooling also describes a different, newer `.kiro/hooks/<id>.json` format (`version: "v1"`, `trigger`, `command` action). I did not find it in the installed extension's schema, so I did not use it. If task 11 shows the `.kiro.hook` file does not fire, try that format.

## Commands run

| Command | Exit code |
| --- | --- |
| `npm install react@18 react-dom@18` | 0 |
| `npm install -D typescript vite @vitejs/plugin-react vitest fast-check @types/react@18 @types/react-dom@18` | 0 (90 packages added, 0 vulnerabilities) |
| `npm test` | 0 |
| `npm run build` | 0 |
| `npm run typecheck` | 0 |

## Results (generated-image tests)

Current summary (after task 10.16; details are in the dated task entries below, e.g. "Task 12" for the Milestone 1 checkpoint and "Task 10.16" for the latest run):
- `npm test`: 31 files, 311 tests passed and 2 expected failures (`it.fails`, the C7 recovery pair left for task 10.17). The inputs are generated images (the `renderCard` output, the bundled Sample_Card and Corrected_Card PNGs from `npm run fixtures`, and transformed variants of those PNGs), hand-built buffers, and jsdom component tests with stubbed canvas and image loaders.
- `npm run typecheck` and `npm run build` pass (JS 192.64 kB, CSS 10.28 kB).
- Browser runs on generated fixtures are recorded per task (10.11 to 10.15). Task 10.16 ran no browser check. None of this is a real-camera result.

## Results (real-camera tests)

None. Not yet done (see the list below).

## Failures

- First `npm install -D ...` call in an earlier attempt printed nothing and did not install the dev dependencies; rerunning the same command succeeded. Cause not investigated.
- Task 10.15 reproduced scanner failures on generated variants of the bundled PNGs (36 tests marked `it.fails`). Task 10.16 fixed 34 of them (see "Task 10.16"). The C7 recovery pair still fails and is left for task 10.17.
- No other failures observed.

## Hook verification

**Status: hook firing not observed by agent — needs user confirmation.**

- Hook file: `.kiro/hooks/test-on-decode-interpreter-edit.kiro.hook` (`fileEdited`, `askAgent`, asks the agent to run `npm test`).
- Schema re-check (installed Kiro 1.5.49, `hook.json`): `when.pattern` is a single `string`. There is no array field, so the file keeps the comma-separated string `src/decode/**/*,src/interpreter/**/*`. Whether Kiro splits on commas is still unconfirmed.
- Edit made by the agent: a one-line comment added to `src/decode/decoder.ts`, then reverted. The agent runs outside the IDE's editor events and could not see whether the hook fired or whether an agent run started. No hook result is recorded.
- Manual run (not a hook run): `npm test` (`vitest run`) with the temporary comment present: 23 test files passed, 138 tests passed.

User checklist:
1. Confirm the hook is enabled in the Kiro Agent Hooks panel.
2. Open `src/decode/decoder.ts` in the Kiro editor, change a comment, and save.
3. Confirm an agent run of `npm test` appears, and note its pass/fail result here.
4. If nothing runs, try a single-glob pattern (`src/decode/**/*`) to test the comma-list uncertainty, then record the outcome.
5. Revert the comment change.

## Needs the developer's physical test or recording

- Real-photo scan test (task 13): not yet done
- Scanner behaviors that the generated case matrix cannot show (list in "Task 10.15"): not yet done
- Webcam test (task 23): not yet done
- Real Demo_Card_Pair photographs and hand-annotated Ground_Truth_Positions (task 28): not yet done
- Demo recording: not yet done
- Deployment URL: not yet done

## Task 2.1: branded types and scale module

- Files: `src/types.ts`, `src/image/scale.ts`, `src/image/scale.test.ts`.
- Decisions:
  - The design leaves `WorkingPixels` undefined. I defined it as `{ width, height, data: Uint8ClampedArray }` (RGBA, row-major).
  - `prepareImage` takes `RawPixels` (ImageData-compatible) instead of `ImageBitmap | HTMLImageElement`, because the task asks for a pure pixel resampler. Reading pixels from a bitmap or image belongs to the input layer (a later task).
  - Resampling is a separable box (area-average) filter stretched corner to corner. If the working size equals the original size, the original buffer is reused unmodified.
  - `PreparedImage`, `Quad`, `CardMapping`, `CardToPhotoMapping`, and `CardToWorkingMapping` live in `src/types.ts` so `DecodedCard` can reference them. The Aligner task can import them from there.
  - Brand constructors (`originalPoint`, `cardRect`, and similar) are in `src/types.ts`.
- Commands: `npm run typecheck` exit 0. `npm test` exit 0 (1 file, 5 tests passed, all unit tests; no property tests for scale yet).

## Task 7.1: shared pixel sampling utilities
- Files: `src/image/sampling.ts`, `src/image/sampling.test.ts`.
- Decisions:
  - The design names no luminance formula, darkness threshold, or adaptive rule (only "the same luminance rule the Decoder uses"). I chose Rec. 709 luma and the rule `luma < DARK_RATIO * paperLuminance` with `DARK_RATIO = 0.55`. This value is an assumption and is not yet tuned on any image.
  - The rule is relative to a paper luminance (default 255). A brightness gradient scales ink and paper together, so passing a locally measured paper luminance (`estimatePaperLuminance`, 90th percentile over a quad on blank paper) keeps the result stable. The Decoder task decides which quad to measure. Corner_Validation can use the default.
  - `sampleQuad` / `darkFractionInQuad` count pixels whose centers (i + 0.5, j + 0.5) lie inside the convex quad (boundary included, either winding), clipped to the image. A quad with no pixel center returns fraction 0.
- Commands: `npm run typecheck` exit 0. `npm test` exit 0 (4 files, 18 tests passed; 5 new unit tests for sampling, no property tests). 4 test files exist because parallel tasks added files.

## Task 3.1: CARD_LAYOUT

- Files: `src/card/cardLayout.ts`, `src/card/cardLayout.test.ts`.
- Steering correction: `.kiro/steering/ghost-in-the-cards.md` said Card_Coordinates are millimetres. design.md defines them as dimensionless (fraction of the Scan_Area side, 0 to 1). I changed the steering line to match design.md. Worksheet coordinates stay in millimetres.
- Layout (mm from the Scan_Area top-left, S = 170): header `{12,12,146,14}`, worked example `{12,30,146,20}`, rows start at y 54 with height 16 and pitch 17 (x 12..158), Choices 28 wide with 3 gap starting at x 36, inset 2 mm vertically (12 high). Sampling regions and bar follow design.md exactly. Every Choice and the worked example are at least 4 mm from the bar and all four sampling regions.
- Worksheet-only regions: maze `{10,186,90,68}`, Ghost start info `{106,186,74,24}`, Predict_Run_Fix `{106,214,74,40}`.
- Additions beyond the design interface: `headerRegion()` for the header/title text area, and exported `CHOICE_ORDER`. Row and Choice accessors throw `RangeError` for a row index outside 0..5.
- Commands: `npm run typecheck` exit 0. `npm test` exit 0 (4 files, 18 tests passed; the 4 layout tests are unit tests only, no property test yet, that is task 3.2).

## Task 5.1: Aligner and homography
- Added `src/decode/homography.ts` (DLT, 8x8 Gaussian elimination with partial pivoting, 3x3 inverse, typed `AlignmentError`), `src/decode/aligner.ts` (`computeMapping`, Card_Coordinates as the unit square), and `rescaleMapping` in `src/image/scale.ts` (applies diag(1/scaleX, 1/scaleY, 1) around the working mapping).
- `src/decode/aligner.test.ts` has 4 unit tests (corner mapping, round trip, degenerate corners, rescale equivalence). `npm run typecheck` and `npm test` passed (4 files, 18 tests). No property tests and no image results yet.
## Task 7.2: Corner_Validation geometry checks
- Added `src/decode/cornerValidation.ts` exporting `checkGeometry(corners, photoSize): GeometryRejection | null` plus the threshold constants. Order: duplicate (distance <= 2% of shorter side), nearly collinear (any triangle < 1% of photo area, or interior angle < 20 or > 160 degrees), crossed (proper edge intersection), out of order (any turn not clockwise on y-down, i.e. positive cross product). Task 7.3 adds the Top_Indicator check and `validateCorners` in the same module.
- `src/decode/cornerValidation.test.ts`: 6 unit tests (valid axis-aligned and 30 degree rotated quad, duplicate tap and near-duplicate, collinear, crossed, counter-clockwise, precedence). No property tests (task 7.4).
- Commands: `npm test` exit 0 (6 files, 36 tests passed). `npm run typecheck` reports 1 error, in `src/card/renderWorksheet.ts:174` (`CHOICE_LABELS[c]` possibly undefined), which is outside this task; none in cornerValidation files.

## Task 8.2: row validation
- Files: `src/decode/rowValidation.ts`, `src/decode/rowValidation.test.ts`.
- API: `validateRows(classifications)` takes 24 `ChoiceClassification`s in row-major order (throws `RangeError` otherwise) and returns six `RowResult`s with regions from `CARD_LAYOUT`. Also exports `PROBLEM_PRECEDENCE` and `explainProblem`.
- Decision: "decoded Instruction" for `repeat_without_action` means an earlier row with exactly one marked Choice, no uncertain Choice, and that Choice not Repeat_Previous. An earlier row with a problem (for example two marks) does not count, so a following Repeat_Previous row also gets `repeat_without_action`. The card is invalid either way.
- Commands: `npm test` exit 0 (7 files, 41 tests passed; 12 new unit tests, no property test yet, that is 8.6). `npm run typecheck` exit 2 with one error, in `src/card/renderWorksheet.ts:174` (`string | undefined`), a file from a parallel task. No errors in the 8.2 files.

## Task 4.1: renderWorksheet (card only)
- `src/card/renderWorksheet.ts` exports `buildWorksheetElements(layout)` (primitives in Worksheet mm) and `renderWorksheet(layout)` (SVG string, 190 x 260 mm viewBox, used for preview and print). Rects go through `cardToWorksheet`; no coordinates are defined outside `CARD_LAYOUT`, apart from small text offsets and the worked-example mini boxes, which are placed relative to `workedExampleRegion` and `headerRegion`.
- Choice labels are printed directly below each Choice (in the 5 mm gap between rows), never inside a Choice region. The worked example shows a mini row with the third box shaded (Turn Right).
- The maze, start information, and exercise regions are left empty. The design signature takes a `maze` argument; that is deferred to Milestone 2.
- Tests in `src/card/renderWorksheet.test.ts` (unit only; the task 4.3 printer property test is not written). Text widths in the overlap test are estimated at 0.6 em per character, so real font rendering is not verified. No print or visual check done yet.
- `npm run typecheck`: passed. `npm test`: 7 files, 41 tests passed.
## Task 8.1: Choice classification
- Files: `src/decode/classifier.ts` (`ClassificationThresholds`, `classifyChoice`, `classifyChoices`, `classifyFraction`), `src/decode/classifier.test.ts`.
- Thresholds (assumed, not tuned on any photograph): `marked` when dark fraction >= 0.35, `blank` when <= 0.08, `uncertain` in between. Reasoning: a shaded box should cover well over a third of the sampled area, residual noise and outline fringe should stay under about 8 percent, and a light tick or scribble lands in between so the student is asked to shade more firmly. A region whose sampled quad holds fewer than 12 pixel centers (for example off the image) is reported `uncertain`, never silently `blank`.
- Pencil darkness: `sampling.ts` is unchanged (`luma < 0.55 * paper`). The classifier uses `luma < 0.75 * paper` (`PENCIL_DARK_RATIO`) because graphite is roughly 0.4 to 0.7 of paper luma. It does this by passing `paperLuminance * 0.75 / 0.55` to `sampleQuad`, and exposes `options.darkRatio` to override.
- Sampled quad inset: 1.5 mm per side, which is 1.5/170 = 0.00882 of the Scan_Area side in Card_Coordinates (the 28 x 12 mm region samples as 25 x 9 mm). It keeps the printed box outline and small alignment error out of the dark count.
- Paper luminance: decided per Choice, from the 1.5 mm border band of the region itself (four strips, 90th percentile each, maximum of the four). I did not use the gaps between Choices or the row region, because Property 6 / Requirement 5.1 require that pixels outside the Choice regions never influence a classification, and a row-wide estimate would pick up the brightest end of a 40 percent gradient. The percentile skips the printed outline; the maximum tolerates pencil over up to three strips. Weakness: if a student shades over all four strips, paper is underestimated and the mark can read blank. Not tested on real photos.
- Commands: `npm run typecheck` exit 0. `npm test` exit 0 (8 files, 47 tests passed). The 6 new classifier tests are unit tests on synthetic buffers (identity-style mapping, outline-only blank, graphite at 0.6 marked and blank under the 0.55 rule, light scribble uncertain, 40 percent gradient, outside-pixel independence). No property tests and no real-image results yet.

## Task 6.1: pixel-buffer card renderer
- Files: `src/testing/cardRenderer.ts`, `src/testing/cardRenderer.test.ts`.
- API: `renderCard(pattern, options)` returns `{ pixels (RGBA, gray), original, groundTruthCorners (TL, TR, BR, BL outer marker corners), choiceCenters[6][4], mapping (card to photo), homography }`. Helpers `blankPattern()` and `patternFromChoices([choice|null x6])`.
- Method: inverse mapping through the generating homography (card scale, in-plane rotation, tilt about an in-plane axis with a pinhole at 3 card sides, translation, then whole-photo quarter turns), 2x2 supersampling. Photo is a square of `imageSize` (default 1000) pixels. Downscale renders at full size, then box-averages to `round(imageSize * scale)`. Ground truth is in the returned (downscaled) photo's own pixels, from the generating homography, not measured from pixels. Corners stay card-labelled after a quarter turn.
- Ranges enforced with `RangeError`: rotation 30 degrees, tilt 25 degrees, gradient 0 to 0.4. Gradient is a linear multiplicative fall-off from 1 to `1 - g` across the photo.
- Drawn: white paper, black markers, black Top_Indicator bar, 0.6 mm outline of luma 40 just outside each Choice region (never inside), shading inside. Header text, row numbers, and the worked example are not drawn.
- Shading (assumptions, not tuned against any classifier): marked = graphite luma 70 to 110 with 5 percent streak gaps, inset 0.8 mm (about 78 percent of the region dark); uncertain = the same graphite in a centered band 40 percent of the region width (about 33 percent dark); blank = paper. Constants are exported. The classifier thresholds (task 8.1) must separate these; adjust the constants if they do not.
- Commands: `npm run typecheck` exit 0. `npm test` exit 0 (9 files, 53 tests passed; 6 new renderer unit tests, no property tests). First `npm test` run had one failing assertion in my own test (floating-point `toBe(255)`), fixed with `toBeCloseTo`.

## Task 4.2: print-card page and control
- Files: `src/card/CardPrinter.tsx` (component plus exported `PRINT_CSS`), `src/card/CardPrinter.test.tsx`. Not wired into `App` (task 10.6).
- The component shows the `renderWorksheet` SVG and a native `<button>` "Print card" calling `window.print()`. The button gets a `:focus-visible` outline.
- Print CSS (inlined in a `<style>` element): `@page { size: auto; margin: 8mm 9mm }`, everything except the worksheet hidden with `visibility`, SVG capped by `max-width: 100%` and `max-height: 100vh`. Its natural size is 190 x 260 mm, so it only shrinks, uniformly. The margins leave at least 192 x 261.4 mm on A4 and Letter. I chose 8 mm top/bottom instead of 10 mm because Letter's 279.4 mm height minus 20 mm is 259.4 mm, less than 260 mm.
- Not verified: no real print or print preview was run, so actual A4/Letter output and `100vh` behavior in print are untested. The tests only check the markup and CSS strings.
- Commands: `npm run typecheck` exit 0. `npm test` exit 0 (10 files, 55 tests passed; 2 new unit tests).
## Task 8.3: decode(image, alignmentInputs)
- Files: `src/decode/decoder.ts`, `src/decode/decoder.test.ts`. Pipeline: `toWorking` on the four corners, `computeMapping`, `classifyChoices`, `validateRows`, then `rescaleMapping` for `mapping`. Pure; no source parameter, no module state.
- `status` is `valid` only when no row has a `primaryProblem`. The Program (1-based `sourceRow`) is built only for a valid card, from the valid rows above the first blank row, so a blank first row gives `{ instructions: [] }`. An invalid card has no `program` property value (`undefined`).
- Classifier thresholds were not changed. The generated-image tests passed with the existing 0.35 / 0.08 thresholds; I did not record the measured dark fractions.
- Tests (generated images only, ground-truth corners, no real photographs): identity and 20 deg rotation + 15 deg tilt + 0.3 gradient + 0.5 downscale both decode Forward, Repeat_Previous, Forward with matching Row_Content; blank card gives an empty Program; marked-after-blank and a leading Repeat_Previous are invalid with no Program. The mapping is within 0.5 px of the generating mapping at the card center. Unit tests only, no property test.
- Commands: `npm test` exit 0 (12 files, 63 tests). `npm run typecheck` exit 2, 7 unused-import errors, all in `src/decode/cornerValidation.ts` (parallel task 7.3, in progress). None in the 8.3 files.

## Task 9.1: Highlighter
- Files: `src/decode/highlighter.ts` (location per design.md), `src/decode/highlighter.test.ts`.
- API: pure `outlineQuad(mapping, region)` (TL, TR, BR, BL via `mapping.toImage`), `drawChoiceOutline`, `drawCorners`, `drawStartHere`. Drawing functions take a minimal `OverlayContext` (a subset of `CanvasRenderingContext2D` plus `canvas.width/height`) so a recording mock can stand in.
- Additions beyond the design: `OutlineStyle = { kind, emphasized?, label? }`, with kinds `marked | blank | uncertain | collision-source | repeat-supplier`. Dash patterns (in line widths): marked solid, uncertain `[6,3]`, blank `[1,4]`, collision-source `[10,3,2,3]`, repeat-supplier `[3,3,9,3]`. Text labels: Marked, Uncertain, Blank, Collision, Repeats this. `emphasized` doubles line width for the selected-row view (Requirement 6.7).
- Scaling: `overlayScale = max(1, longest canvas side / 1000)`. Line width 2 px, font 12 px at scale 1, multiplied by the scale. Strokes get a white halo under the black line so they stay visible on dark photo areas. These sizes are assumptions, not checked on a real photo or in a real browser canvas.
- Not verified: no rendering in a real canvas has been done. Tests use a recording mock only.
- Commands: `npm run typecheck` exit 0. `npm test` exit 1: 70 passed, 21 failed. All 21 failures are in `src/decode/cornerValidation.indicator.test.ts` (task 7.3, a parallel task; error `quad is not iterable` in `sampling.ts`, plus one `indeterminate` vs `confirmed` mismatch). The 7 new highlighter tests pass.

## Task 6.3: Sample_Card and Corrected_Card fixtures
- Command: `npm run fixtures` (`tsx scripts/generateFixtures.ts`). Writes `public/demo/sample-card.png`, `corrected-card.png`, and `sample-card.truth.json`, `corrected-card.truth.json` (corners, 24 Choice centers, Choice widths, transform, marked Choice per row). `public/demo/README.md` says they are generated fixtures and can be swapped for real photographs without code changes.
- PNG encoder: local `src/testing/pngEncoder.ts` (8-bit grayscale, CRC-32 written by hand), compressed with Node's built-in `zlib.deflateSync` passed in by the script. No encoder dependency. New dev dependency: `tsx` (MIT), to run TypeScript that imports extensionless modules. `scripts/` is outside the `tsc` include, so the script itself is not type-checked (the encoder is).
- Transforms (each photo differs, 1200 x 1200 px): sample = rotation 7 deg, tilt 6 deg (axis 20), gradient 0.25 (angle 30), card side 0.74 of the frame; corrected = rotation -6 deg, tilt 8 deg (axis -15), gradient 0.2 (angle 120), card side 0.72. Rows 4 to 6 blank. The script throws if a ground-truth corner falls outside the image.
- Observed: two runs produced identical PNG hashes (deterministic). I viewed `sample-card.png`: rotated and tilted card, left-to-right gradient, rows 1 to 3 marked as specified. I did not view `corrected-card.png`.
- Not verified: that the Decoder reads these images correctly (decoder tasks pending). No real-camera result.
- Tests: `src/testing/pngEncoder.test.ts` (3 unit tests). `npm run typecheck` exit 0. `npm test` exit 1: 21 failed in `src/decode/cornerValidation.indicator.test.ts` (task 7.3, parallel), 70 passed; the encoder tests are among the passing ones. I did not investigate those failures.
## Task 7.3: Top_Indicator check and validateCorners
- Files: `src/decode/cornerValidation.ts` (added `CornerValidationResult`, `validateCorners`, `INDICATOR_MIN_DARK_FRACTION = 0.5`, `INDICATOR_MIN_LEAD = 0.25`), new `src/decode/cornerValidation.indicator.test.ts`.
- The Provisional_Mapping is solved with `solveHomography` from `homography.ts` (unit square to the tapped original corners), not through the Aligner, and is discarded after the check. Each of the four `topIndicatorSamplingRegion` rects is mapped corner by corner, converted with `toWorking`, and measured with `darkFractionInQuad` (the shared `luma < 0.55 * 255` rule). An `AlignmentError` from the solve gives `indeterminate`. Geometry checks run first, and no pixels are read when one fails.
- Signature: the design gives `validateCorners(corners, image)` and the task text gives `(prepared, corners)`. Both argument orders are accepted through overloads, told apart by `Array.isArray`.
- Tests (generated images only, no real photos): blank cards from `renderCard` with `quarterTurns` 0 to 3 at 10 degrees rotation. Correct start is `confirmed`. Starts at card corners 1 to 3 give `wrong_start_corner` with `startFrom.point` equal to the printed top-left corner. A 0.5 downscale is also confirmed. A card with the bar whitened out and a blank white image are both `indeterminate`. A spy on `darkFractionInQuad` shows 0 calls for a crossed selection and 4 calls for a passing one.
- Commands: `npm run typecheck` exit 0. `npm test` exit 0 (14 files, 91 tests passed). My first run failed 21 tests because of a bug in my test: `beforeEach(() => spy.mockClear())` returned the mock, and vitest ran it as a teardown. I fixed it with a block body.

## Task 10.1: image loading and upload error handling
- Files: `src/image/loadImage.ts`, `src/image/loadImage.test.ts`.
- API: `loadImageFromBlob(blob, name?)` is the single path. `loadImageFromFile(file)` and `loadImageFromUrl(url, fetchFn?)` both call it, so the same bytes give the same `LoadedImage` `{ original, width, height, prepared }`. `original` is a displayable `ImageBitmap` (or a canvas copy on the fallback path) and is never drawn into. `prepared` comes from `prepareImage` on pixels read once through a canvas.
- Orientation: `createImageBitmap(blob, { imageOrientation: 'from-image' })`, falling back to an `<img>` from a local object URL (copied to a canvas, URL revoked). `width`/`height` are the displayed (post-orientation) size.
- Errors: `ImageLoadError` with `reason` (`unsupported_type`, `undecodable`, `asset_unavailable`), a plain-language `message` that names the problem and mentions photo upload and "Try a sample card", and `actions: ['upload_photo', 'try_sample_card']`. Rendering is left to tasks 10.5/10.6.
- Type check: MIME type (with `image/jpg` accepted), or the file extension only when the type is empty. A wrong declared type is rejected without trying to decode.
- Network: the only request is a GET with `credentials: 'omit'` for the bundled asset URL. File uploads are read locally.
- Not verified: actual decoding of JPEG/PNG/WebP, EXIF orientation, and the `<img>` fallback need a browser. The tests are Node unit tests of the MIME/extension checks, the error messages, the fetch call shape, and the failure paths (there is no `createImageBitmap` or DOM in Node, so a supported type maps to `undecodable`). No equality test on the two paths yet (task 10.9).
- Commands: `npm run typecheck` exit 0. `npm test` exit 0 (15 files, 100 tests passed; 9 new unit tests).
## Task 6.2: fast-check generators
- Files: `src/testing/arbitraries.ts`, `src/testing/arbitraries.test.ts`. Interpreter generators are left for task 14.
- `rowPatternArbitrary()`: 6 rows of 4 states (blank, marked, uncertain), blank weighted 2 of 4.
- `cardImageArbitrary({ rotation, tilt, brightnessGradient, quarterTurns, scale, pattern, imageSize })`: each numeric option is a fixed number or a `{ min, max }` range (defaults: full supported ranges, scale 0.5 to 1, quarterTurns 0 to 3). Calls `renderCard` with `imageSize` 200 and `supersample` 1 by default, so photos are at most 200 px square. Returns the `renderCard` result plus `pattern` and `params`, including the ground-truth corners and Choice centers. At 200 px the card is small, so tests that decode these images may need a larger `imageSize`. I did not check decoding at 200 px.
- `cornerQuadArbitrary({ forceDuplicate, forceCollinear, forceCrossed, forceOutOfOrder, forceWrongStart, photoSize, base })`: default is a valid jittered quad on a 1000 x 800 photo. Each flag injects one defect (duplicate: one corner within 1.5% of the shorter side of another; collinear: BR on the TL-TR line; crossed: BR and BL swapped; out of order: TR and BL swapped; wrong start: labels shifted 1 to 3 places, geometry stays valid). Returns `forced`, `expectedReason` (precedence of Requirement 4.14) and `startShift`. A wrong start can only be detected with an image, so pair it with `base` set to a generated card's ground-truth corners.
- Tests (smoke, 5 runs each, plus 60 runs over random flag combinations checking `checkGeometry(...) === expectedReason`): 5 pass.
- Commands: baseline before my change: `npm run typecheck` exit 0, `npm test` exit 0 (14 files, 91 tests). After: `npm run typecheck` exit 0, arbitraries test file 5 passed.
- Resumed after a cancelled run: the files were already complete, so nothing was rewritten. Full run afterwards: `npm run typecheck` exit 0, `npm test` exit 0 (16 files, 105 tests passed). Default photo size is 200 px (smaller than the 400 to 600 px suggested) to keep tests fast; pass `imageSize` for larger photos.
## Task 10.4: corner submission flow
- Files: `src/ui/cornerFlow.ts`, `src/ui/cornerFlow.test.ts`.
- `submitCorners(prepared, corners, deps?)` calls `validateCorners` (injectable via `deps.validate`, `deps.decode`). Rejected: `{ kind: 'rejected', reason, message, startFrom?, actions }`, and `decode` is never called. `actions` is `['undo_last_corner', 'restart_corners']`; the UI (10.2/10.5) must wire both to keyboard and pointer. `wrong_start_corner` adds `startFrom { tappedIndex, point, label: 'Start here' }` and the message names which tap it was, relative to the thick printed top bar. Decoded: `{ kind: 'decoded', card, notice? }`, with `TOP_INDICATOR_NOTICE` set only when the indicator is `indeterminate`.
- The function only reads `prepared`, so the original photo is untouched. No Interpreter or Run/Step behavior here (Milestone 1).
- Tests (6 unit tests, injected validate/decode plus one real-validation duplicate case): duplicate rejected without decode, distinct messages per geometry reason, wrong start `startFrom`, passed decodes once, indeterminate notice.
- Commands: `npm run typecheck` exit 0. `npm test` exit 0 (18 files, 116 tests passed). The UI wiring (undo/restart controls, "Start here" marker, notice display) is not built or tested here.

## Task 10.2: Corner_Tap_Fallback

- Added `src/ui/pointerToOriginal.ts` (pure, three-stage client -> container -> `object-fit: contain` box -> original px; `null` in margins; box edge accepted and clamped) with `src/ui/pointerToOriginal.test.ts` (center, corners, letterbox/pillarbox margins, edge clamp).
- Added `src/ui/CornerTapFallback.tsx`: ordered TL, TR, BR, BL prompts using the design wording, "Corner n of 4" and tapped count, unmodified `OriginalPoint` taps, Undo, Start over, Confirm corners (calls `onComplete`; no validation or decode here). Photo and `drawCorners` overlay are canvases at original resolution, CSS-scaled with `object-fit: contain`. Margin taps show "Tap on the photo".
- Keyboard placement: the photo area is focusable; Enter/Space places the next corner at a cursor starting at the photo center; arrow keys move the cursor (1 px, 10 with Shift) as a minimal stand-in. Task 10.3 owns the proper nudging and loupe.
- No new dependencies. The component itself has no rendering test (test environment is `node`); not run in a browser or on a real camera photo.
- Results: `npm run typecheck` clean; `npm test` 18 files, 116 tests passed.

## Task 10.5: Diagnostic_Screen
- Files: `src/ui/DiagnosticScreen.tsx`, `src/ui/diagnosticSummary.ts` (pure text helpers), `src/ui/diagnosticSummary.test.ts`.
- `DiagnosticScreen` props: `image` (`original`, `width`, `height`), `card`, `corners`, optional `notice`, `onRetapCorners`, `onScanAnother`. It draws the photo and all 24 outlines (labelled "R<row> <Marked|Uncertain|Blank>", distinct dash patterns from the Highlighter) and the four corners on a canvas at original resolution, CSS-scaled with `max-width: 100%`. Rows with a Primary_Problem and the selected row get thicker lines.
- Row summary is a list of buttons (`aria-pressed`, plus a "[Selected]" text prefix). Rows with a problem show the explanation and Secondary_Problems. The headline says "Card-reading problem in row(s) ..." for invalid cards and "This card is empty" for an empty card. An optional "Show rectified card" toggle draws a 340 px canvas sampled from the original through `card.mapping`, with the 24 choice boxes outlined.
- Empty card is detected locally as `status === 'valid'` and row 1 blank (`isEmptyCardResult`); it is not wired to `cardGate.ts`, which does not exist yet.
- Tests: 4 Node unit tests of the text helpers. No component test: the project has no jsdom or @testing-library. Not verified: canvas drawing, the rectified view, keyboard behaviour, and the 360 x 640 layout all need a browser.
- Commands: `npm run typecheck` exit 0. `npm test` exit 0 (19 files, 120 tests passed). A first run had one failing test in my new file (a wrong test input); I corrected the input.

## Task 10.3: keyboard nudging and loupe

- `src/ui/CornerTapFallback.tsx` now nudges the most recently placed corner with the arrow keys (1 original px, 10 with Shift, no snapping, clamped to the photo). Before any corner exists, arrows move the keyboard cursor. Enter or Space places the next corner at the active point, so a keyboard user places a corner and then nudges it.
- A dashed black/white crosshair marks the active point while the photo has focus (SVG overlay, same fit as the canvases).
- The loupe (120 CSS px, 4x the displayed scale, crosshair) shows while a pointer or finger is down over the photo. It is placed above the pointer, or beside it near the top, using `pointerToOriginal` for the point under the pointer. The tap commits on pointerup; the loupe is display only. The container uses `touch-action: none` so touch drags do not scroll.
- Pure helpers and tests: `src/ui/nudge.ts`, `src/ui/nudge.test.ts`.
- Not added: Alt/Ctrl 50 px steps. Alt+Arrow is the browser Back shortcut on Windows, so it was skipped.
- `npm run typecheck` and `npm test` pass (21 files, 126 tests). The loupe and marker were not checked in a real browser or on a real touch device.
## Task 10.6: first screen in App.tsx
- Files: `src/App.tsx` (new), `src/App.test.ts`, `src/main.tsx` (now renders `App`).
- State machine: start, loading, tapping, diagnostic. "Upload a photo of your card" (plain `accept="image/jpeg,image/png,image/webp"`, no `capture`) and "Try a sample card" (`loadImageFromUrl(BASE_URL + demo/sample-card.png)`) both end in a `LoadedImage`, then the same `CornerTapFallback` -> `submitCorners` path. Load errors show the `ImageLoadError` message on the start screen with both buttons still available. Stale loads are ignored via a request counter.
- Rejection: the message shows above `CornerTapFallback` (role="alert") while the photo and tapped corners stay, so the component's own Undo and Start over buttons are the retry actions. The message is cleared only on the next confirm; I did not edit `CornerTapFallback.tsx` (task 10.3 owns it).
- Diagnostic: Re-tap corners returns to tapping with the same photo (corners reset); Scan another photo returns to start. Print view is the `#print` hash route showing `CardPrinter`, linked as "Print a blank card".
- Not verified: no browser, 360 x 640 layout, keyboard flow, or real camera check was done. The no-scroll claim on the start screen rests on its small content (heading, one paragraph, two buttons, one link), not a measurement. No component tests (test environment is node).
- Results: `npm run typecheck` exit 0; `npm test` exit 0 (21 files, 126 tests); `npm run build` exit 0.
## Task 10.9: bundled demo pair and tap-driven decode tests
- Files: `src/decode/demoPair.test.ts` (new), `src/testing/pngDecoder.ts` + `pngDecoder.test.ts` (local PNG decoder: 8-bit grayscale/RGB/RGBA, filters 0 to 4, non-interlaced, inflater injected), `src/testing/nodeFiles.ts` (test-only Node fs/zlib/url access through non-literal dynamic imports, because the project has no `@types/node`). No new dependencies; no source file under `src/decode`, `src/image`, or `src/card` was changed.
- The tests read the actual `public/demo/sample-card.png` and `corrected-card.png` and their `.truth.json` (generated fixtures, not photographs) and call `decode()` with the corners from each file's own ground truth. Assertions: Programs `Forward, Repeat_Previous, Forward` and `Forward, Turn_Right, Forward`; marked Choice per row equals the truth file; `RowContent` (rows only, no mappings) equal for rows 1, 3, 4 to 6 and different in row 2; a separate alignment check per photograph (4 corners and 24 Choice centers, original pixels, each within 5% of that Choice's ground-truth width; corners use the smallest width). Thresholds were not changed and no fixture failed to decode.
- Asset versus upload, honest limitation: Node has no browser image decoder. The test stubs `createImageBitmap` and the canvas with the local PNG decoder, then runs the real `loadImageFromUrl` (fetch mock returning the PNG) and `loadImageFromFile` (a `File`). It asserts both paths pass byte-identical data to the shared `loadImageFromBlob`, produce equal `PreparedImage`s, and that the two `DecodedCard`s are equal (status, program, rows, and the mapping probed at 25 card points, because mappings hold closures). It does not show that a real browser decodes the PNG to the same pixels for both paths. `loadImage.ts` has no pixel-decoder injection point and was left unchanged.
- Not verified: real camera photos, real browser decoding, EXIF handling.
- Results: `npm run typecheck` exit 0. `npm test` exit 0 (23 files, 138 tests passed).

## Task 12: Milestone 1 checkpoint (generated-image results only)
- Commands run from the project root, in this order:

| Command | Exit code | Observed output |
| --- | --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | 0 | no errors |
| `npm test` (`vitest run`) | 0 | 23 test files passed, 138 tests passed, duration 11.41 s |
| `npm run build` (`vite build`) | 0 | 34 modules transformed; `dist/index.html` 0.33 kB, `dist/assets/index-BRVAOtgu.js` 178.39 kB (59.44 kB gzip) |

- Every test input is generated: `renderCard` output, the bundled Sample_Card and Corrected_Card PNGs (generated by `npm run fixtures`), or hand-built buffers. No real photograph or camera frame was used, so none of this says anything about real-camera behavior (see "Results (real-camera tests)", still empty).
- No failures in this run. I did not record measured dark fractions or per-card accuracy, so none are claimed.
- Not run: the file-save hook (see "Hook verification"), print preview, a browser session.

## Task 13 preparation: opening the app on a phone (not a test result)
- Command: `npm run dev -- --host`. The `--` passes `--host` through npm to Vite, which sets `server.host` to listen on all network interfaces (the same as `server.host: true` in `vite.config.ts`; the config currently has no `server` block, so the flag is needed each time). I did not run the dev server or open it on a phone.
- To reach it: put the phone on the same Wi-Fi network as the computer, then open the **Network** URL that Vite prints in the terminal (the line starting `Network:`). Use that URL exactly as printed; no address is recorded here because it depends on the network. If no Network line appears or the phone cannot connect, the computer's firewall may be blocking the port (default 5173) for the current network profile.
- Camera: Milestone 1 reads the photo through a file upload, so plain `http://` over the LAN is enough. On most phones the file picker offers "Take photo" or the camera. The browser camera API (`getUserMedia`, webcam task 23) does need a secure context (https or localhost), so it would not work on this LAN URL; that does not affect M1. Whether a given phone's picker offers the camera is for the tester to observe and record.

## Task 10.11: Card selection home screen and visual design system

Decisions
- Home shows the two bundled PNGs (`demo/sample-card.png`, `demo/corrected-card.png`) as previews. Each preview plus label is one `<button>` (native click, tap, Enter, Space). Image `alt` is empty because the button text names the card.
- `correctedCardUrl` added next to `sampleCardUrl`. Both share one `assetUrl` helper and honor the Vite base path.
- `App` state `source: ChosenSource` (`{kind:'sample', id, label}` or `{kind:'upload', fileName}`) is shown on the tapping and results screens. "Back to card choice" clears it and returns home, where either card can be chosen again.
- Samples and uploads still go `loadImageFromBlob` (via `loadImageFromUrl`/`loadImageFromFile`) -> `prepareImage` -> `CornerTapFallback` -> `submitCorners` -> `decode`. No branching on source below the input layer. No ghost animation.
- Styles moved to `src/styles/app.css` (CSS variables: paper #f4ecd8, ink #1c1917, plum #5b2a6e). System font stacks only (Iowan Old Style / Palatino / Georgia for headings, system-ui for controls), so there are no runtime network calls and `index.html` needs no font setup. Max width 1100px. Primary action styled in plum ("Confirm corners", "Print card"); the home screen's primary action is choosing a card.
- Removed the duplicate "Print the card" heading: App has one h1 "Print a blank card"; `CardPrinter` section uses `aria-label`.
- The page no longer focuses the h1 on first load (it showed a focus ring on the title). Focus still moves to the h1 on later screen changes.
- Print CSS in `CardPrinter` is unchanged; `app.css` adds a print rule that sets a white background and removes max width.
- `DiagnosticScreen` and `CornerTapFallback` inline styles were left for 10.12/10.13.
- Contrast figures in `app.css` comments are estimates from the chosen hex values, not measured with a tool.

Commands and results
- `npm run typecheck`: passed.
- `npm test`: 23 files, 141 tests passed (added tests for `correctedCardUrl`, `SAMPLE_CARDS`, `sourceName` in `src/App.test.ts`).
- `npm run build`: passed.

Browser checks (headless Chrome driven by playwright-core installed outside the repo; generated fixture images, not real camera photos)
- Screenshots in `docs/screenshots/before/` and `docs/screenshots/after/` (home, tapping, results at 1280x800 and 360x640). The "before" set uses the old "Try a sample card" button.
- Ran: keyboard Tab + Space opened the corrected card; Tab + Enter opened the original after going back; the source name showed on the tapping and results screens; four clicks on the fixture's ground-truth corners reached results with no page errors.
- Print: `#print` page rendered to a one-page A4 PDF via `page.pdf`. Not checked: real printer output, US Letter, screen reader behavior, measured contrast ratios, touch devices.

## Task 10.12: Fix the corner-selection flow

Observed problems BEFORE the change (headless Chrome via playwright-core in a temp folder outside the repo, Vite dev server, bundled "Original card" fixture; mouse at 1280x800, keyboard, touch emulation at 360x640)
- Keyboard: Tab to the photo, Enter placed corner 1 at the photo center (600, 600). Three Shift+ArrowRight presses then moved the saved corner 1 to 630, 600 (the aria-label said "nudge the last placed corner"). A second Enter placed corner 2 at the same 630, 600, so the user could not get a separate cursor to the next corner and ended with two corners on one spot.
- Wrong start (clicks on corners 2, 3, 4, 1 of the fixture's ground truth, then "Confirm corners"): the message said 'The corner marked "Start here" is your fourth tap', but nothing was drawn. In the screenshot the overlay only had tiny rings with "Corner TL/TR/BR/BL" labels, named by tap order, so they were wrong for a wrong start.
- After pressing "Undo last corner" on that rejection the red-dash error box was still on the page (alert count 1).
- Markers: at 360x640 the photo is 252 px wide for a 1200 px image, so the 8 px rings and 12 px labels drawn at original resolution came out about 2 px and unreadable. The photo box was fixed at 4:3 even for a square photo.
- Touch layout at 360x640: the prompt, status line, photo, and buttons stacked; "Confirm corners" sat at the bottom edge (top 604 px of 640 before any tap, 580 after) so it was partly off-screen. Desktop: photo centered with empty space on both sides, instructions above it.

Changes
- New pure module `src/ui/cornerSelection.ts` (+ `cornerSelection.test.ts`): state `{ corners, cursor, mode: 'place' | 'adjust', selected }` and a reducer with actions tap, place, move, undo, startOver, adjust(index), done. Arrow keys move the placement cursor in place mode and only the selected saved corner in adjust mode. A tap in adjust mode moves the selected corner. After a placement the cursor jumps to the expected region of the next corner (fractions of the photo: TL 0.25/0.25, TR 0.75/0.25, BR 0.75/0.75, BL 0.25/0.75). Undo puts the cursor on the removed point. Also `instructionText`, e.g. "1 of 4 · Tap the top-left marker."
- Steps (`photoNudgeStep` in `src/ui/nudge.ts`): floor(longest side / 1000) px, at least 1, and 10 times that with Shift. That is 1 px and 10 px on the 1200 px fixtures, 4 px and 40 px on a 4000 px photo. The "Keyboard help" text on screen shows the actual step.
- Keys on the photo: arrows, Enter or Space places (or finishes adjusting), keys 1 to 4 select a saved corner to adjust, Escape finishes adjusting. On-screen controls: Adjust: Corner 1..4 buttons (aria-pressed) and Done, always with the text line "Mode: placing corner 2 / adjusting corner 1 / all corners placed".
- `src/decode/highlighter.ts`: new `drawNumberedCorners` (rings plus numbers 1 to 4, sized in on-screen pixels; the selected corner gets a dashed ring and the text "(selected)"). `drawStartHere` takes an optional `scale`. Tests added in `highlighter.test.ts`.
- `src/ui/CornerTapFallback.tsx` rewritten: new props `problem`, `startFrom`, `onCornersChanged` (called on place, tap, undo, start over, nudge in adjust, and entering adjust). "Confirm corners" is now "Read card" (disabled until four corners exist). Validation still runs only through `onComplete`, which App calls on Read card. The placement cursor is a dashed crosshair with the text "Next: n". The problem message moved into the component (role alert, focused so it scrolls into view). All inline styles moved to `src/styles/app.css`.
- `src/App.tsx`: the rejection keeps `startFrom`; `onCornersChanged` clears the message and the marker; the photo and the tapped corners are kept. The "Opened:" banner is one line.
- Layout (`app.css`): two columns at wider than 760 px (photo left, instructions and actions right). At 760 px and below it stacks with a sticky instruction bar on top and a sticky one-row action bar at the bottom; the photo height is capped so it fits between them at 360x640.
- A first mobile version put the actions in two rows. The browser run then showed a tap on the bottom-right corner was swallowed by the sticky bar (instruction stayed at "3 of 4"). I made the bar one row and capped the photo height; the next run passed.

Commands and results
- `npm run typecheck`: exit 0. `npm test`: 24 files, 154 tests passed (new: cornerSelection 8 unit tests + 1 property test with `pbtParams()`, 1 `photoNudgeStep` test, 3 highlighter tests). `npm run build`: exit 0 (JS 183.59 kB, CSS 5.88 kB).

Browser checks performed AFTER the change (generated fixture, not real camera photos; 34 scripted checks, 34 passed, 0 page errors)
- Keyboard only, desktop: focus photo; placed four distinct corners by arrows and Enter at the fixture's ground-truth positions ((220,118), (1116,226), (994,1105), (128,994)); cursor started at (300,300) for corner 1 and (900,300) for corner 2; after moving the cursor for corner 2, key "1" showed corner 1 still at its placed position; adjust mode text shown and Escape left it; adjusted corner 2 by 3 px with arrows; undid one corner via the Undo button using Enter; cursor started on the removed point; replaced the corner (2 px off); Read card (focus + Enter) reached the results screen with "Repeat" in the text.
- Mouse, 1280x800: four clicks, instruction text after each tap, photo left of the panel, Read card reached results.
- Touch emulation, 360x640: four taps, instruction and Read card in the viewport at scrollY 0, whole photo between the two sticky bars, Read card by tap reached results.
- Wrong start (clicks on corners 2, 3, 4, 1; mouse desktop, and touch 360x640 for the alert): alert shown, "Start here" drawn, photo and corners kept, Read card still enabled. The alert disappeared after Undo, Start over, selecting Corner 2 by button, and selecting corner 3 by key; the overlay pixel count dropped after Undo (22515 to 10414) and was 0 after Start over; a new tap after Undo placed corner 4. I did not test a "tap while adjusting after an error" case separately.
- Screenshots (viewed): `docs/screenshots/after/tapping-desktop.png`, `tapping-mobile.png`, `tapping-two-placed-*.png`, `tapping-keyboard-desktop.png`, `tapping-complete-desktop.png`, `tapping-start-mobile.png`, `tapping-mobile-full.png`, `wrong-start-desktop.png`, `wrong-start-mobile.png`, `results-desktop.png`, `results-mobile.png`. I took the screenshots before the last change (a top margin on "Back to card choice"), which I did not re-run in the browser.
- Not checked: a real phone or real touch device, screen readers, the "Corrected card" through this flow, photos other than the 1200 px square fixtures (the 4000 px step sizes are unit-tested only), Firefox/Safari. On the mobile wrong-start screenshot the long error message pushes the photo down so the sticky bars cover part of it until the user scrolls.
- Component regression tests are left for task 10.14.

## Task 10.13: Redesign the results screen

Changes
- `src/ui/DiagnosticScreen.tsx` rewritten; all inline styles moved to `src/styles/app.css` (`gic-results*`, `gic-program*`, `gic-attention`, `gic-rowlist*`). The only inline style left is the CSS variable `--gic-photo-ratio` (the photo's aspect ratio, known at run time).
- Order: "Decoded program" heading and headline, the program as numbered text boxes ("1 Forward", "2 Repeat Previous", "3 Forward"), an "Empty card" explanation when row 1 is blank, a "Needs attention" list (row summary plus the plain-language explanation) for an invalid card, the comparison notice, then actions, the photo with all 24 outlines and the unchanged legend, and a "Row details" list (aria-pressed row buttons, as before). An invalid card shows no program steps.
- Source: "Showing: Original card", or the uploaded file name (`sourceShortName`; `ChosenSource` sample now carries `title`). The corner screen still shows the longer "Opened:" text.
- Actions: for a sample, primary "Try the corrected card" / "Try the original card" calls the same `onSample` load, so it goes load, manual corner tapping, decode (no cached result). Secondary: "Re-tap corners", "Choose another card", "Upload your own photo", plus the existing "Show rectified card" toggle. For an upload, primary is "Choose another card"; secondary "Re-tap corners", "Upload your own photo". The single hidden file input now renders on every screen so upload works from results.
- Comparison (pure, in `diagnosticSummary.ts`): `programSteps`, `programLine`, `attentionRows`, `rowContentLabel`, `changedRows` (RowContent only, no mappings), `changeNoticeText`, `recordDecoded` (keeps the latest decode and the most recent one from a different source). App shows e.g. "Changed from the previous card: row 2 (Repeat Previous → Turn Right)" when an earlier, different source was decoded in this session; "No rows changed from the previous card." if identical.
- Layout: two columns above 760 px (photo left, results right); at 760 px and below it stacks as program, actions, photo, rows.

Commands and results
- `npm run typecheck`: exit 0. `npm test`: 24 files, 160 tests passed (new: 5 tests in `diagnosticSummary.test.ts`, 1 in `App.test.ts`). `npm run build`: exit 0 (JS 185.03 kB, CSS 7.80 kB).

Browser checks performed (headless Chrome via playwright-core in a temp folder outside the repo, Vite dev server, bundled generated fixtures, not real camera photos; script run twice, final run 40 passed, 1 failed)
- Desktop 1280x800 (mouse + keyboard) and 360x640 (touch emulation): opened the original card, clicked/tapped its four ground-truth corners, Read card. Program text was "1 Forward", "2 Repeat Previous", "3 Forward"; "Showing: Original card"; primary "Try the corrected card"; no change notice. Pressed the primary action (Enter on desktop, tap on mobile): went to the "Mark the card corners" screen (Opened: Corrected card), tapped the corrected card's corners, Read card. Program "1 Forward", "2 Turn Right", "3 Forward"; notice exactly "Changed from the previous card: row 2 (Repeat Previous → Turn Right)"; primary "Try the original card".
- Layout: desktop photo is left of the results; at 360x640 no horizontal overflow, the program and primary action are inside the first viewport (primary bottom 356 px of 640) and the photo starts below it. Row button aria-pressed toggled. Primary action showed a 3 px solid outline when reached by Tab from the heading.
- Upload: an uploaded file shows "Showing: sample-card.png" and primary "Choose another card"; "Re-tap corners" returns to tapping; "Upload your own photo" from sample results opened the file chooser and went to tapping; the comparison notice also appeared after decoding that upload.
- The one failing check ("no page errors", desktop first page only) was a 404 for `/favicon.ico` (the project has no favicon); it is not from this change. I did not fix it.
- Screenshots (overwritten/added, viewed for the corrected card desktop and 360x640 viewport): `docs/screenshots/after/results-desktop.png`, `results-mobile.png`, `results-mobile-viewport.png`, `results-corrected-desktop.png`, `results-corrected-mobile.png`, `results-corrected-mobile-viewport.png`.
- Not checked: an invalid card (card-reading problem) or an empty card in the browser (only unit-tested via helpers), the 24 outlines by pixel count (checked by eye in the screenshot only), print output of the results screen, screen readers, measured contrast, real devices, other browsers, "Show rectified card" after this redesign.

## Task 10.14: Regression tests, browser verification, and build notes

Dependencies added (dev only; versions and licenses read from `node_modules/*/package.json`)

| Package | Version | License |
| --- | --- | --- |
| `jsdom` | 29.1.1 | MIT |
| `@testing-library/react` | 16.3.3 | MIT |
| `@testing-library/user-event` | 14.6.13 | MIT |
| `@testing-library/dom` | 10.4.2 | MIT |

- `@testing-library/dom` is a peer dependency of `@testing-library/react` 16, so it is listed explicitly. `@testing-library/jest-dom` was not added; the tests use plain `expect` on DOM properties. `npm install` reported 0 vulnerabilities.
- `vite.config.ts` is unchanged (environment stays `node`). Component tests opt in with a per-file `// @vitest-environment jsdom` comment, so the existing node tests are unaffected.

Regression tests added (all pass)
- `src/ui/CornerTapFallback.test.tsx` (10 tests): four distinct corners placed by keyboard and passed to `onComplete`; cursor start positions; moving the separate cursor never moves a saved corner; explicit Adjust (key and on-screen buttons, Done) moves only the chosen corner; undo one corner, replace it, Read card gets the replacement; "Start here" drawn from `startFrom`; photo canvases stay mounted with a problem shown; `onCornersChanged` fires on undo, new corner, entering adjust, nudge in adjust, and start over (not on leaving adjust); Undo by Enter.
- `src/App.flow.test.tsx` (20 tests): both sample buttons by click, by Enter, and Space; the source name on the corner screen; going back home offers both cards; four distinct keyboard corners, Read card, program `1 Forward, 2 Repeat Previous, 3 Forward`; undo one, replace, read; original to corrected shows `1 Forward, 2 Turn Right, 3 Forward` and the exact change notice for row 2; wrong start draws "Start here", shows the alert, keeps the photo, four corners and Read card, and does not reload; the alert and the marker clear on Undo, Start over, Adjust by button, and Adjust by key; a correct retry after Start over reaches results; file picker cancelled on home and on the corner screen (change event with no files) keeps the screen and shows no error; the same file chosen twice loads twice and the input value is cleared after each choice; an upload of bytes that are not an image gives the plain-language error with both cards still offered.
- `src/favicon.test.ts` (2 tests): `index.html` declares the icon and is a complete document.
- Stubs (`src/testing/appHarness.ts`, test-only): a recording canvas 2D context, and image loaders that decode the real bundled PNG bytes with the local PNG decoder and run the real `prepareImage`. Everything after loading is the real production code (corner selection, `validateCorners`, `decode`, results). No production behavior was changed for the tests. `src/testing/nodeFiles.ts` now builds the file URL with Node's own `URL` (the jsdom `URL` resolved it to `C:\public\...`).
- Limits of these tests: jsdom has no layout, so corners are placed with the keyboard, not pointer taps. The "reselect same file" test checks that the input value and `files` are cleared after each choice (the mechanism that makes a browser fire `change` again) and that a second upload loads again; jsdom cannot show what a real browser's file picker does.
- The "new tap after an error" case is covered as "place a corner after Start over". With four corners placed, a tap or Enter does nothing, so the only way to place a new corner after an error is to Undo or Start over first.
- Property tests: none added for this task.

Bugs and gaps found by the browser run, and fixes
- `/favicon.ico` returned 404 (reported in 10.13). Added `public/favicon.svg` (plum ghost on paper color) and `<link rel="icon" href="%BASE_URL%favicon.svg">` in `index.html`. Regression test: `src/favicon.test.ts`.
- `index.html` ended with `</html` (missing `>`). Fixed; same regression test.
- `npm run preview` did not exist. Added `"preview": "vite preview"` to `package.json`.
- No app behavior bugs found in the flows below.

Browser verification (headless Chrome 'C:/Program Files/Google/Chrome', playwright-core 1.65 in a temp folder outside the repo; scripts not kept in the repo). Run twice with the same script: against `npm run dev` (http://localhost:5173) and against `npm run preview` of the production build (http://localhost:4173). Result both times: 70 checks passed, 0 failed, 0 console or page errors, 0 HTTP responses >= 400. All images are the generated fixtures (and one re-encoded JPEG copy of them), not real camera photos.
- Home, desktop 1280x800 (pointer): both sample previews loaded (1200x1200 each); two named card buttons; Upload and Print link present; no horizontal overflow; favicon declared with no 404.
- Acceptance, pointer, desktop: Original card by click, the corner screen names "Original card — Forward, Repeat Previous, Forward", four mouse clicks on ground-truth corners, Read card, program `1 Forward, 2 Repeat Previous, 3 Forward`, "Showing: Original card". Then "Try the corrected card": corner screen names Corrected card, program `1 Forward, 2 Turn Right, 3 Forward`, notice "Changed from the previous card: row 2 (Repeat Previous → Turn Right)". Choose another card showed both cards.
- Acceptance, keyboard only, desktop (Tab, Enter, Space, arrows, Shift+arrows; no mouse): started from the Corrected card (reached by 2 Tab presses, opened with Enter), Tab to the photo, four corners placed with arrows and Enter at the ground-truth positions, Tab to Read card, Enter, program `Forward, Turn Right, Forward`; Tab to "Try the original card" (3 px solid focus outline), Enter, repeated, program `Forward, Repeat Previous, Forward`, notice "row 2 (Turn Right → Repeat Previous)". Separately: Space opened the Original card, and Tab + Enter on "Back to card choice" offered both cards.
- Mobile 360x640 (touch emulation, taps): home, corner screen, and results have no horizontal overflow; both card buttons inside the viewport width; Read card inside the viewport after four taps; original and corrected programs correct; row 2 change notice shown.
- Upload (desktop): `public/demo/sample-card.png` via `setInputFiles` shows "Your photo: sample-card.png", decodes to the correct program, results say "Showing: sample-card.png" with primary "Choose another card". A JPEG copy (re-encoded in the browser from the PNG at quality 0.92, 105,696 bytes) with the same ground-truth corners also decoded to `Forward, Repeat Previous, Forward`. A `.txt` file gave the plain-language "not a photo type" error on home with both cards still offered.
- Cancel (`setInputFiles([])`): a `change` event fired; on home it stayed home with no alert; on the corner screen with two corners placed it stayed ("3 of 4") with no alert.
- Reselect the same file: the input value was `''` after choosing; a second `setInputFiles` with the same file loaded again (corner screen reset to "1 of 4"), and `change` events counted 4 for the cancel, upload, cancel, reselect sequence.
- Wrong starting corner (corners 2, 3, 4, 1), desktop mouse and 360x640 touch: alert "You started at the wrong corner...", "Start here" drawn (overlay canvas ink pixels rose, 13918 to 22515 desktop, 46876 to 70668 mobile), photo and four corners kept with Read card enabled. Undo removed the alert and the marker (ink fell); Start over emptied the overlay; a correct retry reached the right program.
- Print (`#print`, print media, `page.pdf`): A4 and Letter each gave a PDF with exactly 1 page (A4 MediaBox 595.92 x 842.88 pt, Letter 612 x 792 pt). The worksheet SVG renders 718 x 983 css px (190:260 aspect kept) and fits inside the printable area of 726 x 1062 (A4) and 748 x 996 (Letter) css px with the page margins of 8 mm 9 mm; I used a viewport of that size with print media emulation as a stand-in for pagination. I opened both PDFs in headless Chrome's PDF viewer and looked at them: one page, all four corner markers, the header, the worked example, and six rows are visible and not clipped. The maze, Ghost start, and exercise areas are empty by design (Milestone 2). No UI element other than the worksheet is visible in print media.
- Screenshots: `docs/screenshots/before/` (6 files, from before task 10.11) and `docs/screenshots/after/` (re-taken at the end of 10.14 against the dev server, final UI): `home-desktop.png`, `home-mobile.png`, `tapping-desktop.png`, `tapping-mobile.png`, `results-desktop.png`, `results-mobile.png`, and also `tapping-two-placed-*`, `tapping-complete-desktop`, `tapping-corrected-desktop`, `results-mobile-viewport`, `results-corrected-*`, `results-corrected-mobile-viewport`, `wrong-start-*`. Not re-taken (kept from task 10.12, UI unchanged since): `tapping-keyboard-desktop.png`, `tapping-mobile-full.png`, `tapping-start-mobile.png`. I did not view the re-taken images one by one; the run's checks above are the evidence.

Commands and results
- `npm run typecheck`: exit 0. `npm test`: 27 files, 192 tests passed. `npm run build`: exit 0 (JS 185.03 kB, CSS 7.80 kB).

Not verified
- Real phone photo (Task 13, still pending, user-owned) and any real camera behavior.
- Real touch devices (only Chrome touch emulation).
- Screen readers; measured contrast ratios.
- Browsers other than headless Chrome (no Firefox, Safari, Edge).
- Physical printing, and real page layout in the print dialog (only `page.pdf` output and a viewport stand-in).
- A real OS file picker (Playwright sets files directly, so the browser's own "same file" behavior was not exercised).
- Pointer placement in jsdom (covered in the real browser only).
- Hook firing (see "Hook verification"; not confirmed by me).

## Scanner interface verification, November 30, 2026

Moved photo upload and printing above the sample cards. At 360 by 640 CSS pixels the upload control moved from y=1112 to y=207. Replaced the full-width sample thumbnails with compact previews, and refreshed the desktop and mobile home screenshots. Separate uploads now have distinct scan identities even when they share a filename. Corner placement follows the initiating pointer through release or cancellation.

Verification: typecheck and production build passed. Vitest passed 193 tests across 27 files, including a new same-filename scan comparison. The existing Chrome verification script passed all 70 checks against the production preview. Additional browser checks exercised a cancelled chooser, comparison of two uploads named scan.png, row selection, the straightened preview, returning to corner selection, the print control, and ignoring a second pointer's release. Browser image checks used generated fixtures. Task 13 remains pending a marked physical worksheet and a phone photo. This verification was performed outside Kiro.

## Task 10.15: scanner case matrix (generated variants of the bundled PNGs)

Generated-image results only. Every input is a transformed copy of the two bundled generated fixtures (`public/demo/sample-card.png`, `corrected-card.png`). Nothing here is a real-camera result; that section stays empty. No detector, validation, classifier, or sampling code was changed in this task.

What was added or changed
- `src/ui/readCard.ts` (new): pure `readCard(prepared, { kind: 'find_markers' } | { kind: 'tapped_corners', corners })`, returning `markers_not_found` (message), `rejected` (reason, message, `startFrom`), or `decoded` (card, the corners used, notice, `recoveredFromGridTaps`). The code moved out of `App.tsx` unchanged: the recovery condition (decoded, notice present, card invalid, `tapsEncloseGrid`), its notice text, and the not-found message. `App.tsx` now calls `readCard` and renders the result (`showRead`); the comparison history stays in App.
- `src/testing/photoVariants.ts` (new): pure transforms on gray `RawPixels` with bilinear sampling. Geometric transforms are similarities; the same similarity maps the truth corners and Choice centers, and Choice widths scale by its factor. Shrinking averages ceil(1/scale)^2 bilinear samples per pixel. Also: lighting (exposure and a linear gradient, no point moves), marks painted in Card_Coordinates through the truth homography (solved from the four truth corners with `homography.ts`), and Answer_Grid corners from the truth homography and `CARD_LAYOUT`.
- `src/decode/scannerCases.test.ts` (new): the case matrix, 77 tests, including setup checks that the C7 and C8 crops cut what they claim. `src/testing/photoVariants.test.ts` (new, 11 tests) and `src/ui/readCard.test.ts` (new, 5 tests).
- `src/testing/nodeFiles.ts`: added `deflateFast` (zlib level 1) so the 4032 x 3024 test PNG encodes faster. PNG is lossless, so the pixels are the same.

Path and assertions
- Each variant is encoded with the local PNG encoder, wrapped in a `File`, and loaded with the real `loadImageFromFile` (browser decoding stubbed as in `demoPair.test.ts`). Then `readCard` runs findMarkers or takes the taps, then `validateCorners`, then `decode`. `readCard` receives only the `PreparedImage` and the taps. File names and truth values never reach findMarkers, validateCorners, or decode; the truth is used only to place taps and check results.
- Checked per test: the Find markers outcome; Row_Content equal to the unchanged image decoded with its own truth corners; the 4 drawn corners (within 5 percent of the smallest Choice width) and the 24 Choice centers (within 5 percent of that Choice's width) in original pixels; the Program the truth file declares; `validateCorners` gives passed and confirmed on the corners used; row 4 `uncertain_mark` for C10; `markers_not_found` for C7 and C8.
- Tests that fail today are registered with `it.fails`. `OBSERVED_FAILURES` in the test file names each observed failure, and the test title repeats it. A bookkeeping test fails if an entry names no registered case.
- How the numbers below were measured: overlay errors, top-indicator edge fractions (the `validateCorners` sampling with the default paper level 255), and Choice dark fractions (`classifyChoice`) come from the production functions. The detector numbers (fill ratios, share of dark grid cells, component sizes) come from a probe that rebuilds findMarkers' dark mask with the same rules: subsampling step ceil(longest side / 600), r+g+b < 270, 4-connected components. The probe ran from a temp folder outside the repo and was not kept.

Variant parameters
- C2: resize by 1/3 to 400 x 400. C3: resize by 2.5 to 3000 x 3000, placed at (900, 10) in a 4032 x 3024 frame of desk gray (luma 200). C5: 90 degrees clockwise, exact pixel copy.
- C4: +30 degrees (clockwise on screen) about the center, canvas expanded to 1640 x 1640, exposed area desk gray 200. The bundled cards are already rotated (+7 and -6 degrees per their truth files), so the sample card ends up at about 37 degrees and the corrected card at about 24. The sample case is therefore beyond the 30 degrees of Requirement 3.3; the corrected case is inside it.
- C6: every value times 0.45, then a linear fall-off from 1 to 0.6 across the card's extent toward the lower right (45 degrees). This sits on top of the fixtures' own 25 and 20 percent gradients. The paper level the classifier estimates at row 4 Forward is 86 (sample) and 81 (corrected), against 229 and 224 unchanged.
- C7: left crop halfway between the leftmost marker and the next one (x from 194 for the sample, bottom-left marker removed; x from 174 for the corrected card, top-left removed). C8: left crop 30 percent into the leftmost marker (x from 142 and 113), so its outer corner lies 14 px outside the photo.
- C9: taps at the four Answer_Grid outer corners (TL, TR, BR, BL), each moved 1.0 mm on the card in fixed directions: (0.8, -0.6), (-0.6, -0.8), (0.8, 0.6), (-0.6, 0.8) mm. Run on C1, C4, and C6.
- C10: row 4 Forward Choice, painted before the C6 lighting. Light shading: values times 0.8 over the Choice inset 0.8 mm (the renderer's pencil inset). Firm partial scribble: values times 0.35 over a centered band 40 percent of the Choice width. Both marks on C1 and on C6 lighting, each read with true-corner taps, Find markers, and the C9 grid taps.

Case matrix (observed in task 10.15, before any fix). "Sample" is `sample-card.png`, "corrected" is `corrected-card.png`. Tolerances are 5 percent of Choice width in original pixels.

| Case | What it catches | Observed result now | Image or path |
| --- | --- | --- | --- |
| C1 unchanged | A broken shared upload path; a result tied to the file name or an expected answer | Pass, both cards, Find markers and true-corner taps. Find markers corners at most 2.8 px off (sample, tolerance 7.2) and 2.4 px (corrected, 7.0); centers at most 0.28 and 0.25 of tolerance. The corrected bytes uploaded as `sample-card.png` read Forward, Turn Right, Forward. | The bundled bytes in a `File`, 1200 x 1200 |
| C2 downscaled | Size floors in detection, too few sampled pixels per Choice, scale rounding | Pass, both. Corners at most 1.2 px off (tolerance 2.4) and 1.0 px (2.3); centers at most 0.39 and 0.32 of tolerance. | 400 x 400 |
| C3 upscaled in a phone frame | Original-to-working scale bugs, detector subsampling precision, overlays at full resolution | Pass, both. Corners at most 8.3 px off (tolerance 18.0) and 8.2 px (17.4); centers at most 0.33 and 0.36 of tolerance. | 4032 x 3024, working image 1600 x 1200 |
| C4 rotated 30 degrees | Axis-aligned squareness or fill tests that reject rotated markers; outer-corner selection | Sample: **fail**, Find markers finds nothing. The four marker components on findMarkers' grid (step 3) fill 0.515, 0.564, 0.540, and 0.556 of their bounding boxes; two are under the 0.55 limit. True-corner taps pass. Corrected: pass (fills 0.633, 0.619, 0.577, 0.596; corners at most 3.9 px off, tolerance 7.0). | 1640 x 1640, card at about 37 (sample) and 24 (corrected) degrees |
| C5 quarter turn | Corner order and Top_Indicator orientation | Pass, both. Corners at most 2.4 px and 2.2 px off. | 1200 x 1200, top bar on the right edge |
| C6 dim, uneven light | A fixed darkness threshold in detection; the paper level 255 in the top-indicator check; false flags on blank Choices | Find markers: **fail**, both. 70.4 and 71.1 percent of findMarkers' grid is below its fixed threshold (r+g+b < 270), and three markers merge into one region of 252,920 and 252,634 cells (size limit 3,240). Only the top-left marker, in the bright corner, qualifies. True-corner taps, top indicator: **fail**, both. All four edge regions are 1.00 dark under the default paper level 255, so the check is indeterminate and the notice appears. True-corner taps, content: pass (no false flags, correct Program). | 1200 x 1200, paper 81 to 86 at row 4 |
| C7 one marker fully cut off | Detection that does not refuse; a recovery the user cannot carry out | Refusal: pass, both (three square components). Recovery: **fail**, both. The message says "Tap the outside tip of each square", but one square is outside the photo (Requirement 3.9, task 10.17). | 1006 x 1200 (sample, bottom-left gone), 1026 x 1200 (corrected, top-left gone) |
| C8 one marker partly cut off | A truncated square at the photo edge used as a marker, which shifts the overlays | **Fail**, both: an alignment is produced. The cut marker touches the photo edge and passes every test (sample: 292 cells, 16 x 22, fill 0.83; corrected: 321 cells, 17 x 23, fill 0.82). Its corner is 14.2 px off (tolerance 7.2) and 14.4 px off (7.0); centers up to 8.2 px (1.14 of tolerance) and 6.3 px (0.87). The Programs still read correctly. | 1058 x 1200 and 1087 x 1200 |
| C9 Answer_Grid tapped | A grid-tap recovery that depends on the decode or validation outcome | On C1 (both) and C4 corrected: pass. The grid taps validate as indeterminate (edge dark fractions 0.05, 0.06, 0.05, 0.42 on C1; 0.04, 0.05, 0.04, 0.42 on C4 corrected), decode to an invalid card, findMarkers finds the markers, and the recovery aligns to them (corners at most 3.9 px off). On C4 sample and C6 (both): **fail**. The grid taps also validate as indeterminate (C6: all four edges 1.00), but findMarkers finds nothing, so the grid-tap decode is shown with 6 (C4) or 4 (C6) rows `uncertain_mark` and no Program; drawn corners 98 to 354 px off, centers up to 188 px (25.7 times tolerance). | Taps 1 mm from the Answer_Grid corners on C1, C4, C6 |
| C10 faint mark | Faint marks read as blank (or as marked); a recovery that hides a real card problem | **Fail**, all 24 tests. Light shading: dark fraction 0.00 on C1 (both) and 0.04 and 0.00 on C6, read blank, so the card stays valid. Scribble: dark fraction 0.45 (marked from 0.35), read marked, so the Program gains a fourth Forward. On C1 the grid taps are recovered, and the misread row 4 is shown as part of a valid card. On C6, Find markers and the recovery fail as in C6 and C9. | Row 4 Forward on C1 and C6; taps, Find markers, grid taps |

Runtime
- `npx vitest run src/decode/scannerCases.test.ts`: 22.3 s for 75 tests, then 24.1 s for the final 77 (JSON reporter, file start to end; all pass, the 36 `it.fails` as expected). In the 22.3 s run the first C3 test took 3.9 s (sample) and 4.6 s (corrected), and the first C4 test 2.2 s and 2.1 s. Most of that is loading the 4032 x 3024 and 1640 x 1640 PNGs through the stubbed decoder and `prepareImage`. Variants and reads are built once per file and shared between tests.
- Full `npm test`: 47.1 s wall, against 36.7 s before this task.

Other observations
- Under `tsx` (Node 22), `findMarkers` took 466 to 611 ms per call on the 1200 px fixtures, 483 to 583 ms of it in the connected-component pass. A throwaway copy outside the repo with the per-iteration `add` closure moved out of the loop took 28 to 92 ms. Under Vitest the same reads took 50 to 350 ms. Not measured in a browser and not changed here.
- After a failed grid-tap read (C4 sample, C6), the results headline says "Choose Re-tap corners to find the markers automatically", but Find markers fails on those photos, so that advice does not lead to a read.

Browser reproduction (headless Chrome `C:/Program Files/Google/Chrome`, playwright-core 1.65.1 in `%TEMP%\pw`, outside the repo; script not kept)
- Against `npm run dev` (http://localhost:5173/), 360 x 640 with `hasTouch` and `isMobile`, taps with `page.touchscreen.tap`. Tap targets are the exact Answer_Grid outer corners from each image's truth, mapped to CSS pixels through the displayed photo box (`object-fit: contain`). When a corner was under the sticky action bar, the script scrolled it to mid-screen first, as a user would.
- C4 and C6 files were written by `photoVariants` to `%TEMP%\pw\t1015\upload` (outside the repo) and uploaded with `setInputFiles`.
- Overlay check: the results canvas (original resolution) is compared with the plain photo. A Choice counts as outlined when each of its four true edges has overlay ink (difference above 60) within 3 px. The same count on a quad 2.5 mm inside each Choice should be 0 for an aligned overlay. Screenshots were checked by eye as well.

| Photo | Action | Shown | Overlays |
| --- | --- | --- | --- |
| Original card (bundled) | Four grid taps, Read card | "1 Forward, 2 Repeat Previous, 3 Forward"; "Notice: Your taps outlined the answer boxes. The scanner aligned to the four black squares around them." | On the boxes: 24 of 24 outlined, 0 of 24 inside; corner rings on the black squares |
| Corrected card (bundled) | Four grid taps, Read card | "1 Forward, 2 Turn Right, 3 Forward"; the same notice | 24 of 24, 0 of 24 |
| C4 sample upload | Find markers and read card | Stays on the corner screen: "Could not confirm all four black squares and the top bar. Tap the outside tip of each square, starting at the top left and going clockwise." | None drawn |
| C4 sample upload | Then four grid taps, Read card | Heading "Check the four corner markers", no Program, no notice line, primary action "Re-tap corners" | Not on the boxes: 10 of 24 outlined, 7 of 24 inside; outlines squeezed inside the answer grid |
| C4 corrected upload | Find markers and read card | "1 Forward, 2 Turn Right, 3 Forward", no notice | 24 of 24, 0 of 24 |
| C4 corrected upload | Re-tap corners, four grid taps, Read card | The same Program and the grid-taps notice | 24 of 24, 0 of 24 |
| C6 sample and corrected uploads | Find markers and read card | The same not-found message as C4 sample | None drawn |
| C6 sample and corrected uploads | Then four grid taps, Read card | "Check the four corner markers", no Program | 8 of 24 outlined, 6 of 24 inside, on both |

- No console errors, page errors, or HTTP responses of 400 or more in the six browser contexts. The dev server was stopped afterwards.
- Screenshots in `docs/screenshots/before-scanner/` (23 files): `original-` and `corrected-` with `grid-taps`, `grid-result`, `grid-overlay`; `C4-sample-card-` and `C6-sample-card-`, `C6-corrected-card-` with `find-markers`, `grid-taps`, `grid-result`, `grid-overlay`; `C4-corrected-card-` with those plus `find-markers-overlay`. I viewed `original-grid-taps`, `original-grid-overlay`, `C4-sample-card-grid-result`, `C4-sample-card-grid-overlay`, `C4-corrected-card-grid-overlay`, `C6-sample-card-find-markers`, and `C6-sample-card-grid-overlay`; the others only through the numbers above.

Behaviors that still need a physical phone photo (the generated cases cannot show them)
- Real pencil: graphite sheen, uneven pressure, smudges, erasures, and faint marks as they really look. C10 multiplies pixel values.
- Real light: shadows, glare, colored light, phone auto-exposure and white balance. C6 is a multiplier and a linear gradient.
- Real optics: tilt beyond the fixtures' 6 to 8 degrees, lens distortion, focus and motion blur, sensor noise, JPEG compression, EXIF rotation.
- Real surroundings: desks with dark or square objects near the card, a curled sheet, a marker partly hidden by a finger. The variants use a flat gray desk and straight crops.
- Color: the variants are gray; a phone photo is a color JPEG.
- Loading a 12-megapixel phone JPEG in a real browser. C3 is a PNG decoded by the local test decoder; the browser run used PNGs up to 1640 px.

Commands and results
- `npm run typecheck`: exit 0.
- `npm test`: exit 0, 30 files, 254 passed and 36 expected failures (290 tests), 47.1 s. Before this task: 27 files, 197 passed, 36.7 s.
- `npm run build`: exit 0 (JS 189.97 kB, CSS 10.28 kB).

Limits
- Reproduction only; the failures are for task 10.16, except the C7 recovery pair for task 10.17.
- The browser run used the dev server and exact grid corners. The Vitest cases use 1 mm offsets.
- The browser overlay numbers come from pixel differences against the transformed truth, not from the app's mapping.

## Task 10.16: fixes for the reproduced scanner failures (generated variants of the bundled PNGs)

Generated-image results only. Every input is a transformed copy of the two bundled generated fixtures, built by `src/testing/photoVariants.ts` as in task 10.15. Nothing here is a real-camera result; that section stays empty. No browser check was run in this task.

How the numbers were measured
- A probe (tsx 4.23.15 on Node 22.18.0, in `%TEMP%\t1016`, outside the repo, not kept) builds every variant exactly as `scannerCases.test.ts` does and calls the production `findMarkers`, `validateCorners`, `readCard`, and `classifyChoice`.
- "Before" is the same probe run against a copy of `src/` taken before any change in this task. Its numbers match the ones recorded in task 10.15. The C4 fill ratios and the C6 dark-cell share and merged-region sizes under the old threshold come from the task 10.15 probe; this task did not re-measure them.
- "After" is the probe run against the changed repo. Tolerances are 5 percent of Choice width in original pixels: corners against the smallest Choice width, centers against each Choice's own width ("of tol." is the largest center error divided by its tolerance).

Fixes, and the cases each one fixed
1. Rotation-invariant square test (`src/decode/findMarkers.ts`). Fixes C4 sample markers and C9 on C4 sample.
   - Before: an axis-aligned bounding box, with fill (cells / box area) of at least 0.55 and box aspect 0.65 to 1.55. A square at about 37 degrees fills about 0.51 of its box.
   - After: second moments of the region. The elongation sqrt(major / minor eigenvalue) must be at most 1.55, the old aspect limit. The solidity, cells / (12 sqrt(det of the covariance)), must be at least 0.85. Solidity is 1.0 for a filled square or rectangle at any rotation and pi/3 = 1.05 for a disk; rings and L shapes score lower. The marker center is now the centroid instead of the box center.
   - Unchanged: the size limits (16 cells to 0.9 percent of the grid) and the group rule. The detector still needs exactly one group of four similar squares that matches the card's area and passes `validateCorners` with the top indicator confirmed (a wrong start is rotated). Anything ambiguous still returns no markers.
2. Darkness relative to the local paper level (`src/decode/findMarkers.ts`). Fixes C6 markers, C9 on C6, and C10 on C6 by Find markers and by grid taps (both cards).
   - Before: the fixed rule r+g+b < 270.
   - After: the shared rule `isDark(luma, paper)` from `src/image/sampling.ts` (luma below 0.55 of paper). Paper comes from a coarse map: the 90th percentile of each block (the grid's longer side split into 24 blocks), then the maximum over the 3 x 3 neighboring blocks. On the 1200 px fixtures the blocks are 25 cells, so the window is 75 cells, about 3.5 marker sides. On C3 and C4 the window is 69 cells, about 5 marker sides.
3. Top-indicator check against the paper beside each region (`src/decode/cornerValidation.ts`, `src/card/cardLayout.ts`). Fixes C6 taps-indicator (both cards). Fix 2 also needs it in C6, because findMarkers only accepts a group with a confirmed top indicator.
   - Each sampling region is measured against the brighter of two paper strips on the same edge, each summarized by its 90th percentile. Paper is never read inside the region, because the top region lies on the bar. A strip outside the photo is ignored; when both are outside, the old default of 255 is used.
   - The strips are a new layout method, `CARD_LAYOUT.topIndicatorPaperRegions(edge)`: 3 to 8 mm in from the edge (the depth of the sampling region), at 14 to 57 mm and 113 to 156 mm along the edge. `cardLayout.ts` is outside the files the task lists for fixes. I added the strips there because the steering doc requires every position to come from `CARD_LAYOUT`. A new layout test checks that they lie at least 4 mm from everything printed and from the bar zone of every edge.
   - The 50 percent and 25-point thresholds are unchanged. `topIndicatorEdgeFractions` is exported for tests and probes.
4. No region that touches the photo edge (`src/decode/findMarkers.ts`, Requirement 3.11). Fixes C8 (both cards). A region with any cell on the first or last grid row or column is never a marker.
5. Recovery condition (`src/ui/readCard.ts`, Requirements 4.23 to 4.25). Together with fixes 1 to 3, this fixes C9 on C4 sample and on C6, and the C10 grid cases.
   - Before: the taps were replaced only when they decoded with a notice to an invalid card.
   - After: on every "Read card" with taps, `readCard` runs findMarkers. When four markers are found and `tapsEncloseGrid` holds, it validates the detected corners (they must pass with the indicator confirmed) and decodes them. The taps are never validated or decoded on that path. In every other case the taps go through `submitCorners` unchanged, so a rejection or a card problem is shown (4.24). Detected corners that fail validation are not used, and the taps are read instead.
   - `readCard(prepared, request, deps?)` takes injectable `validate`, `decode`, and `findMarkers`, like `submitCorners`. `tapsEncloseGrid` returns false instead of throwing for degenerate markers.
6. Faint marks (`src/decode/classifier.ts`, `src/image/sampling.ts`, Requirement 5.19). Fixes all 24 C10 cases, together with fixes 2 and 5 for the dim and grid ones.
   - The marked threshold went from 0.35 to 0.65.
   - New rule: an area whose mean luminance is below 0.88 of the local paper level is at least uncertain, never blank.
   - `sampleQuad` now also returns `meanLuminance`, and each Choice detail carries `luminanceRatio`. The paper estimate and the per-pixel pencil rule (0.75 of paper) are unchanged.

Before and after, per case ("sample" = `sample-card.png`, "corrected" = `corrected-card.png`)

| Case | Before (task 10.15 code) | After (task 10.16) |
| --- | --- | --- |
| C1 unchanged | Pass. Find markers corners at most 2.81 px off (sample, tol. 7.20) and 2.37 px (corrected, tol. 6.96); centers 0.28 and 0.25 of tol. | Pass. Corners 1.92 and 1.56 px; centers 0.21 and 0.18 of tol. The swapped-name uploads read the Program of their own pixels (new test). |
| C2 400 px | Pass. 1.17 and 1.00 px (tol. 2.40, 2.32); centers 0.39 and 0.32. | Pass. 1.11 and 1.00 px; centers 0.30 and 0.32. |
| C3 4032 x 3024 | Pass. 8.31 and 8.16 px (tol. 18.0, 17.4); centers 0.33 and 0.36. | Pass, same numbers. |
| C4 rotated | Sample: **fail**, no markers (box fills 0.515, 0.564, 0.540, 0.556). Corrected: pass, 3.88 px, centers 0.44. | Sample: **pass**. Corners 3.70 px (tol. 7.20), centers 0.27. The four marker regions have 174 to 197 cells, solidity 0.99 to 1.00, elongation 1.02 to 1.05. Corrected: pass, 3.88 px, centers 0.40. |
| C5 quarter turn | Pass. 2.39 and 2.18 px; centers 0.20 and 0.16. | Pass. 2.39 and 2.07 px; centers 0.15 and 0.17. |
| C6 dim, uneven | Find markers: **fail**, both. 70.4 and 71.1 percent of the grid was dark, and three markers merged into one region of 252,920 and 252,634 cells. Taps-indicator: **fail**, edge fractions 1.00, 1.00, 1.00, 1.00 (indeterminate). Taps-content: pass. | Find markers: **pass**, both. 4.95 and 4.48 percent of the grid is dark; corners 1.92 and 1.56 px; centers 0.21 and 0.18. Taps-indicator: **pass**, fractions 1.00, 0.00, 0.00, 0.00 (confirmed). Taps-content: pass, with no false flags. |
| C7 marker fully cut off | Refusal: pass (three marker regions). Recovery message: fail (task 10.17). | Refusal: pass. Recovery message: **still fails**, unchanged (task 10.17). |
| C8 marker partly cut off | **Fail**, both: an alignment from the cut marker, corner 14.21 and 14.37 px off (tol. 7.20, 6.96), centers 1.14 and 0.87 of tol. | **Pass**, both: no markers. The cut marker region (304 and 335 cells, elongation 1.38 and 1.37) touches the photo edge and is rejected. |
| C9 Answer_Grid taps | C1 (both) and C4 corrected: pass, recovered. C4 sample and C6 (both): **fail**, no recovery; drawn corners up to 353.65, 353.65, and 348.90 px off; centers up to 25.73, 25.73, and 25.53 times tol. | All six: **pass**, recovered. Corners at most 1.92 / 1.56 (C1), 3.70 / 3.88 (C4), 1.92 / 1.56 px (C6); centers at most 0.40 of tol. The grid taps themselves still validate as indeterminate (edge fractions 0.04 to 0.06 and 0.41 to 0.42). The recovery no longer depends on that. |
| C10 faint mark | **Fail**, all 24. Light shading: dark fraction 0.000 and 0.000 (C1), 0.039 and 0.000 (C6), read blank. 40 percent scribble: 0.448, read marked, so the Program gains a fourth Forward. C6 also failed at Find markers and recovery. | **Pass**, all 24. Light shading: same dark fractions, luminance ratio 0.792 and 0.795 (C1), 0.773 and 0.787 (C6), read uncertain. Scribble: 0.448 (luminance ratio 0.685 to 0.702), read uncertain. Row 4 is `uncertain_mark` with no Program by true-corner taps, Find markers, and recovered grid taps, on C1 and C6 lighting. |

Chosen thresholds and margins (generated images only)
- Classifier distributions, measured over C1 to C6 on both PNGs. Each Choice was read with true-corner taps and with Find markers corners; grid-tap recoveries use the same marker corners.

| Measure | Firm full marks (36 per path) | Blank Choices (252 per path) | C10 light shading (4) | C10 40 percent scribble (4) |
| --- | --- | --- | --- | --- |
| Dark fraction | 0.966 to 0.993 | 0.000 | 0.000 to 0.039 | 0.448 to 0.450 |
| Mean luminance / paper | 0.366 to 0.384 | 0.954 to 0.995 | 0.773 to 0.796 | 0.684 to 0.702 |

  The 160 blank Choices of the C10 variants fall in the same blank ranges.
- `markedMinDarkFraction` 0.65 (was 0.35): 0.316 below the lowest firm mark and 0.200 above the scribble. I placed it below the midpoint (0.71), because real firm pencil probably covers less of the box than the renderer's shading (not measured).
- `blankMaxDarkFraction` 0.08: unchanged, 0.080 above the highest blank Choice.
- `blankMinLuminanceRatio` 0.88 (new): 0.074 below the darkest blank Choice (C6 sample) and 0.084 above the brightest light shading.
- Detector, over the 48 marker regions of C1 to C6: solidity 0.99 to 1.01 (minimum 0.85, margin 0.14); elongation 1.01 to 1.10 (maximum 1.55, margin 0.45). The C8 cut markers (elongation 1.37 and 1.38) are inside the elongation limit, so the edge rule alone rejects them. Dark share of the grid is 2.45 to 4.95 percent on C1 to C6.
- Top indicator with true-corner taps, C1 to C6: the bar edge measures 1.00 and every other edge 0.00. Against the unchanged thresholds, that is 0.50 above the 0.50 minimum and 0.75 above the 0.25 lead.

Tests changed or added
- `src/decode/scannerCases.test.ts`: 34 `it.fails` became `it`, with no assertion changed. Four tests were added:
  - the type checker confirms that `findMarkers` takes only a `PreparedImage` and `decode` takes only `(PreparedImage, AlignmentInputs)`, and that `PreparedImage` holds only `original`, `working`, and `scale`
  - with recording steps injected into `readCard`, every argument is that `PreparedImage` or four finite points
  - the sample bytes uploaded as `corrected-card.png`, the corrected bytes as `sample-card.png`, and the dim sample as `corrected-card.png` give the Program of their own pixels by Find markers, taps, and grid taps
  - two loads of the same bytes read identically (C4 sample, C6 corrected, C10 light on C6), including 25 mapped probe points (Requirement 5.13)
- `src/decode/classifier.test.ts`: two expectations conflicted with Requirement 5.19 and were changed.
  - `classifyFraction(0.35)` was expected to be marked. It is now uncertain, because a 40 percent scribble at 0.45 must be uncertain. The test now reads its bounds from `DEFAULT_THRESHOLDS`.
  - Graphite at 0.6 of paper under the shared 0.55 rule was expected to be blank. It is now uncertain: the area is clearly darker than paper, so it must not be blank. The test still checks that this rule counts no dark pixel.
  - Three tests were added: the luminance rule, light shading at 0.8 of paper, and firm shading across 40 percent of the width.
  - No renderer test was changed. `cardRenderer.test.ts` checks the renderer's pixels with the 0.55 rule, not the classifier.
- `src/ui/readCard.test.ts`: 10 new tests. One checks the test taps against `tapsEncloseGrid`, including degenerate markers, which give false rather than an exception. The other 9 inject `validate`, `decode`, and `findMarkers`, and every injected decode asserts that its corners passed validation first (Requirement 4.15). They cover:
  - grid taps rejected as a wrong start: recovered
  - grid taps that would decode to a valid but wrong card: recovered
  - correct taps on a card with a problem: kept, and the problem is shown
  - taps off the grid: kept, as a rejection with nothing decoded, or as a decode with the top-indicator notice
  - no markers: kept
  - detected markers that fail validation: not used
  - Find markers with and without markers
- `src/decode/findMarkers.test.ts` (new, 4 tests, synthetic images):
  - squares at 0, 15, 30, 37, 45, and 60 degrees pass the shape test
  - a ring, a 28 x 12 box, and a bar fail it
  - a square touching the photo edge fails, and the same square 2 px in passes
  - under 0.45 exposure with a 40 percent fall-off, four squares stay separate and 1.44 percent ink gives under 2 percent dark cells
- `src/decode/cornerValidation.indicator.test.ts`: a dim, uneven rendered card, upright and turned a quarter. The right start is confirmed and a wrong start is caught.
- `src/card/cardLayout.test.ts`: placement of the paper strips.

Still failing
- C7 recovery, both cards (`it.fails`): the not-found message asks the user to tap each square, and one square is outside the photo (Requirement 3.9). The message and the recovery action are task 10.17. Detection itself refuses C7 correctly.

Other observations
- findMarkers per call under tsx: 306 to 892 ms before, 10 to 171 ms after. The slowest call was the first one in the process. The per-iteration closure in the component pass is gone.
- Because of Requirement 4.23, `readCard` now runs findMarkers on every "Read card" with taps, not only after an invalid decode.
- Open risks, not tested on generated images or real photos:
  - The paper map takes the maximum over about 3.5 to 5 marker sides, so paper in a hard shadow next to bright paper could count as dark.
  - Smudges, eraser marks, or taps slightly off would lower a blank Choice's mean below 0.954.
  - A real firm mark may cover less than 0.65 of the sampled area.
- `design.md` was not changed. It still describes `ClassificationThresholds` with two fields and the Top_Indicator sampling without the paper strips.

Commands and results
- `npm run typecheck`: exit 0.
- `npm test`: exit 0. 31 files, 311 passed and 2 expected failures (313 tests). Vitest duration 49.67 s, 52.6 s wall. Before this task: 30 files, 254 passed and 36 expected failures (290), 47.1 s.
- `npx vitest run src/decode/scannerCases.test.ts` (JSON reporter): 35.1 s for 81 tests, against 24.1 s for 77 in task 10.15. The new determinism test takes 4.3 s (it reloads the 1640 px C4 PNG), and the renamed-upload and argument tests take 1.6 s and 0.7 s. The slowest cases are still the first C3 reads (4.8 and 4.4 s) and the first C4 reads (2.2 and 2.0 s).
- `npm run build`: exit 0 (JS 192.64 kB, CSS 10.28 kB; was 189.97 kB).

Files changed
- Source: `src/decode/findMarkers.ts`, `src/decode/cornerValidation.ts`, `src/decode/classifier.ts`, `src/image/sampling.ts`, `src/ui/readCard.ts`, and `src/card/cardLayout.ts` (paper strips only).
- Tests: `src/decode/scannerCases.test.ts`, `src/decode/classifier.test.ts`, `src/ui/readCard.test.ts`, `src/decode/findMarkers.test.ts` (new), `src/decode/cornerValidation.indicator.test.ts`, `src/card/cardLayout.test.ts`.
- `src/App.tsx` is unchanged. It calls `readCard(prepared, request)` as before.
