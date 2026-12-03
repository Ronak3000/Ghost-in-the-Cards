// Card_Printer drawing (card only, Milestone 1). Every position comes from CARD_LAYOUT and is converted
// to Worksheet millimetres with layout.cardToWorksheet. Black and white only.
// The maze, Ghost start info, and Predict_Run_Fix regions are intentionally left empty in this milestone.

import { CARD_LAYOUT, CHOICE_ORDER, SCAN_AREA_SIDE_MM, type CardLayout, type CornerName } from './cardLayout';
import { cardPoint, cardRect, type CardRect, type WorksheetPoint, type WorksheetRect } from '../types';

export type WorksheetColor = 'black' | 'white';

export type WorksheetElement =
  | {
      kind: 'rect';
      role: 'page' | 'corner_marker' | 'top_indicator' | 'choice' | 'example_box' | 'example_choice';
      rect: WorksheetRect;
      fill: WorksheetColor;
      stroke?: WorksheetColor;
      strokeWidthMm?: number;
      /** Row (0-based) for `choice`, corner name for `corner_marker`. */
      rowIndex?: number;
      choiceIndex?: number;
      corner?: CornerName;
    }
  | {
      kind: 'text';
      role: 'title' | 'subtitle' | 'row_number' | 'choice_label' | 'example_text';
      at: WorksheetPoint; // baseline anchor
      text: string;
      sizeMm: number;
      anchor: 'start' | 'middle';
      bold?: boolean;
    };

/** Choice labels shown on the card, in CHOICE_ORDER. */
export const CHOICE_LABELS: readonly string[] = ['Forward', 'Turn Left', 'Turn Right', 'Repeat Previous'];

const mm = (v: number): number => v / SCAN_AREA_SIDE_MM; // millimetres -> Card_Coordinates fraction

function toWorksheetRect(layout: CardLayout, r: CardRect): WorksheetRect {
  const tl = layout.cardToWorksheet(cardPoint(r.x, r.y));
  const br = layout.cardToWorksheet(cardPoint(r.x + r.width, r.y + r.height));
  return { x: tl.x, y: tl.y, width: br.x - tl.x, height: br.y - tl.y } as WorksheetRect;
}

/** Builds the card drawing as a list of primitives positioned in Worksheet millimetres. */
export function buildWorksheetElements(layout: CardLayout = CARD_LAYOUT): WorksheetElement[] {
  const els: WorksheetElement[] = [];
  const pt = (x: number, y: number): WorksheetPoint => layout.cardToWorksheet(cardPoint(x, y));

  els.push({
    kind: 'rect',
    role: 'page',
    rect: { x: 0, y: 0, width: layout.pageSizeMm.width, height: layout.pageSizeMm.height } as WorksheetRect,
    fill: 'white',
  });

  // Corner_Markers: solid black, flush with the Scan_Area corners.
  for (const corner of ['top_left', 'top_right', 'bottom_right', 'bottom_left'] as const) {
    els.push({
      kind: 'rect',
      role: 'corner_marker',
      rect: toWorksheetRect(layout, layout.cornerMarkerRegion(corner)),
      fill: 'black',
      corner,
    });
  }

  // Top_Indicator: a wide solid black bar, visibly different from the square markers.
  els.push({
    kind: 'rect',
    role: 'top_indicator',
    rect: toWorksheetRect(layout, layout.topIndicatorBar()),
    fill: 'black',
  });

  // Header/title.
  const header = layout.headerRegion();
  els.push({
    kind: 'text',
    role: 'title',
    at: pt(header.x + header.width / 2, header.y + mm(8)),
    text: 'Ghost in the Cards',
    sizeMm: 7,
    anchor: 'middle',
    bold: true,
  });
  els.push({
    kind: 'text',
    role: 'subtitle',
    at: pt(header.x + header.width / 2, header.y + mm(13)),
    text: 'Shade one box in each row, from row 1 down. Leave the rows you do not need empty.',
    sizeMm: 2.8,
    anchor: 'middle',
  });

  // Worked example: framed box, text, and a mini row with the third box shaded.
  const ex = layout.workedExampleRegion();
  els.push({
    kind: 'rect',
    role: 'example_box',
    rect: toWorksheetRect(layout, ex),
    fill: 'white',
    stroke: 'black',
    strokeWidthMm: 0.3,
  });
  els.push({
    kind: 'text',
    role: 'example_text',
    at: pt(ex.x + mm(4), ex.y + mm(6.5)),
    text: 'Worked example',
    sizeMm: 3.4,
    anchor: 'start',
    bold: true,
  });
  els.push({
    kind: 'text',
    role: 'example_text',
    at: pt(ex.x + mm(4), ex.y + mm(12)),
    text: 'Third box shaded = Turn Right.',
    sizeMm: 2.8,
    anchor: 'start',
  });
  els.push({
    kind: 'text',
    role: 'example_text',
    at: pt(ex.x + mm(4), ex.y + mm(16.5)),
    text: 'The ghost turns right.',
    sizeMm: 2.8,
    anchor: 'start',
  });
  const miniW = 14;
  const miniPitch = 17;
  const miniLeft = ex.x + ex.width - mm(4 + 3 * miniPitch + miniW);
  for (let k = 0; k < 4; k++) {
    els.push({
      kind: 'rect',
      role: 'example_choice',
      rect: toWorksheetRect(layout, cardRect(miniLeft + mm(k * miniPitch), ex.y + mm(5), mm(miniW), mm(10))),
      fill: k === 2 ? 'black' : 'white',
      stroke: 'black',
      strokeWidthMm: 0.4,
      choiceIndex: k,
    });
  }

  // Six numbered rows with four Choices each. Text stays outside every Choice region.
  for (let r = 0; r < 6; r++) {
    const row = layout.rowRegion(r as 0 | 1 | 2 | 3 | 4 | 5);
    els.push({
      kind: 'text',
      role: 'row_number',
      at: pt(row.x + mm(4), row.y + row.height / 2 + mm(2.4)),
      text: String(r + 1),
      sizeMm: 7,
      anchor: 'start',
      bold: true,
    });
    for (let c = 0; c < CHOICE_ORDER.length; c++) {
      const region = layout.choiceRegion(r, c as 0 | 1 | 2 | 3);
      els.push({
        kind: 'rect',
        role: 'choice',
        rect: toWorksheetRect(layout, region),
        fill: 'white',
        stroke: 'black',
        strokeWidthMm: 0.4,
        rowIndex: r,
        choiceIndex: c,
      });
      // Label sits just below its Choice, outside the region.
      els.push({
        kind: 'text',
        role: 'choice_label',
        at: pt(region.x + region.width / 2, region.y + region.height + mm(3.2)),
        text: CHOICE_LABELS[c] ?? '',
        sizeMm: 2.4,
        anchor: 'middle',
      });
    }
  }
  return els;
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number): string => String(Math.round(v * 1000) / 1000);

/**
 * Renders the card as an SVG string sized 190 x 260 mm. The same output is used for the screen preview and print.
 */
export function renderWorksheet(layout: CardLayout = CARD_LAYOUT): string {
  const body = buildWorksheetElements(layout)
    .map((e) => {
      if (e.kind === 'rect') {
        const stroke = e.stroke
          ? ` stroke="${e.stroke}" stroke-width="${n(e.strokeWidthMm ?? 0.3)}"`
          : '';
        return `<rect x="${n(e.rect.x)}" y="${n(e.rect.y)}" width="${n(e.rect.width)}" height="${n(e.rect.height)}" fill="${e.fill}"${stroke} data-role="${e.role}"/>`;
      }
      const weight = e.bold ? ' font-weight="bold"' : '';
      return `<text x="${n(e.at.x)}" y="${n(e.at.y)}" font-size="${n(e.sizeMm)}" text-anchor="${e.anchor}"${weight} fill="black" font-family="Arial, Helvetica, sans-serif" data-role="${e.role}">${esc(e.text)}</text>`;
    })
    .join('');
  const { width, height } = layout.pageSizeMm;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}mm" height="${height}mm" role="img" aria-label="Ghost in the Cards printable card">` +
    `<title>Ghost in the Cards printable card</title>${body}</svg>`
  );
}
