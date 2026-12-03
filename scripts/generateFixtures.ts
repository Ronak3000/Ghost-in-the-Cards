// Generates the bundled Demo_Card_Pair: public/demo/sample-card.png and public/demo/corrected-card.png,
// plus a Ground_Truth_Positions JSON file for each. Deterministic: same code, same bytes.
// Run with: npm run fixtures
//
// The two images use slightly different transforms, as two separate photographs would, so each photo is
// aligned on its own. Both are generated fixtures; replace the PNG files with real photographs of the
// same card and the app needs no code change (see public/demo/README.md).

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { CARD_LAYOUT, CHOICE_ORDER } from '../src/card/cardLayout';
import { cardPoint } from '../src/types';
import { patternFromChoices, renderCard, type RenderOptions } from '../src/testing/cardRenderer';
import { encodeGrayPng } from '../src/testing/pngEncoder';

const outDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'demo');
const IMAGE_SIZE = 1200;

const idx = (name: (typeof CHOICE_ORDER)[number]): number => CHOICE_ORDER.indexOf(name);

interface Fixture {
  file: string;
  rows: (number | null)[];
  transform: RenderOptions;
}

const fixtures: Fixture[] = [
  {
    file: 'sample-card',
    rows: [idx('Forward'), idx('Repeat_Previous'), idx('Forward'), null, null, null],
    transform: {
      rotationDeg: 7,
      tiltDeg: 6,
      tiltAxisDeg: 20,
      brightnessGradient: 0.25,
      gradientAngleDeg: 30,
      cardFraction: 0.74,
      offsetX: 0.01,
      offsetY: 0.015,
    },
  },
  {
    file: 'corrected-card',
    rows: [idx('Forward'), idx('Turn_Right'), idx('Forward'), null, null, null],
    transform: {
      rotationDeg: -6,
      tiltDeg: 8,
      tiltAxisDeg: -15,
      brightnessGradient: 0.2,
      gradientAngleDeg: 120,
      cardFraction: 0.72,
      offsetX: -0.012,
      offsetY: -0.01,
    },
  },
];

mkdirSync(outDir, { recursive: true });

for (const fx of fixtures) {
  const rendered = renderCard(patternFromChoices(fx.rows), { ...fx.transform, imageSize: IMAGE_SIZE });
  const { width, height } = rendered.pixels;

  for (const p of rendered.groundTruthCorners) {
    if (p.x < 0 || p.y < 0 || p.x > width || p.y > height) throw new Error(`${fx.file}: a corner lies outside the image`);
  }

  // Ground-truth Choice width: distance between the left and right edge midpoints of the Choice region.
  const choiceWidths = Array.from({ length: 6 }, (_, r) =>
    Array.from({ length: 4 }, (_, c) => {
      const rect = CARD_LAYOUT.choiceRegion(r, c as 0 | 1 | 2 | 3);
      const left = rendered.mapping.toImage(cardPoint(rect.x, rect.y + rect.height / 2));
      const right = rendered.mapping.toImage(cardPoint(rect.x + rect.width, rect.y + rect.height / 2));
      return Math.hypot(right.x - left.x, right.y - left.y);
    }),
  );

  const png = encodeGrayPng(rendered.pixels, (d) => deflateSync(d, { level: 9 }));
  writeFileSync(resolve(outDir, `${fx.file}.png`), png);

  const truth = {
    image: `${fx.file}.png`,
    generated: true,
    units: 'original pixels of the image file, origin top-left, y down',
    width,
    height,
    markedChoicePerRow: fx.rows.map((i) => (i === null ? null : CHOICE_ORDER[i])),
    transform: { ...fx.transform, imageSize: IMAGE_SIZE },
    cornerOrder: ['top_left', 'top_right', 'bottom_right', 'bottom_left'],
    corners: rendered.groundTruthCorners.map((p) => ({ x: p.x, y: p.y })),
    choiceCenters: rendered.choiceCenters.map((row) => row.map((p) => ({ x: p.x, y: p.y }))),
    choiceWidths,
  };
  writeFileSync(resolve(outDir, `${fx.file}.truth.json`), JSON.stringify(truth, null, 2) + '\n');
  console.log(`${fx.file}.png ${width}x${height}, ${png.length} bytes`);
}
