---
inclusion: always
---

# Ghost in the Cards: project conventions

## Card format
- A card has six rows. Each row has four Choices in fixed order: Forward, Turn_Left, Turn_Right, Repeat_Previous. A shaded Choice marks the row's Instruction.
- Everything on the card sits inside the 170 mm square Scan_Area: header, rows, Choices, four Corner_Markers, Top_Indicator bar, worked example. Only the printed maze, Ghost start info, and Predict_Run_Fix exercise lie below it.
- Black and white only.

## Coordinates
- Worksheet: millimetres, origin at the top-left of the 190 x 260 mm page, y down.
- Card_Coordinates: dimensionless, fraction of the Scan_Area side (0 to 1 on both axes), origin at the outer top-left corner of the top-left marker (Worksheet 10, 10 mm), y down. Convert only with `cardToWorksheet` / `worksheetToCard`.
- Alignment points are the OUTER corners of the four Corner_Markers, which coincide with the Scan_Area corners. Corner order: top-left, top-right, bottom-right, bottom-left.
- Every position (printing, sampling, overlays) is read from `CARD_LAYOUT`. Never hard-code coordinates elsewhere.

## Pixel spaces
- Original pixels: the full-resolution photo. Taps, overlays, and Highlighter output use these.
- Working pixels: the downscaled copy (max dimension 1600) used for sampling and decoding.
- Only `src/image/scale.ts` converts between them. Use the branded types so mixing fails to compile. Never modify the original photo.

## Decoding
- Every Input_Source (upload, sample card, webcam snapshot) goes through the single pure `decode(image, alignmentInputs)`. No source-specific branching below the input layer.
- Corner_Validation runs before the Aligner and Decoder. A rejected corner set never reaches `decode`.
- An invalid card has no Program and the Interpreter is never invoked.

## Accessibility
- Every action is keyboard operable. State is never conveyed by color alone: use text labels and distinct dash patterns.
- Problems are explained in plain language.

## Testing and honesty
- Property tests use `pbtParams()` from `src/testing/pbt.ts` (fixed seed, at least 100 runs).
- Never write invented results into BUILD_NOTES.md, the README, or the write-up. Generated-image and real-camera results go in separate sections.
