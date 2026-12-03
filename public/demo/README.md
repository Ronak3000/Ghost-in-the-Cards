# Demo card pair

`sample-card.png` and `corrected-card.png` are **generated fixtures**, not photographs. They are rendered by
`scripts/generateFixtures.ts` (`npm run fixtures`) from `CARD_LAYOUT` with a different mild rotation, tilt, and
brightness gradient for each file.

- `sample-card.png`: rows 1 to 3 are Forward, Repeat_Previous, Forward. Rows 4 to 6 are blank.
- `corrected-card.png`: the same card with only row 2 changed to Turn_Right.
- `sample-card.truth.json` and `corrected-card.truth.json`: Ground_Truth_Positions (four outer marker corners,
  24 Choice centers, and Choice widths) in pixels of the matching PNG, computed from the generating transform.

## Replacing them with real photographs

Overwrite the two PNG files with real photographs of the same printed card (keep the file names). The app loads
each file as a single image and decodes it through the normal pipeline, so no source code changes. Replace the
`.truth.json` files with hand-annotated positions in the same format if tests should check alignment against them.
Rerunning `npm run fixtures` overwrites all four files with generated versions.
