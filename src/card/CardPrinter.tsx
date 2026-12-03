// Card_Printer page: worksheet preview plus a "Print card" button.
// The preview and the printed output use the same SVG from renderWorksheet (190 x 260 mm).

import { useMemo } from 'react';
import { CARD_LAYOUT } from './cardLayout';
import { renderWorksheet } from './renderWorksheet';

/**
 * Minimal print stylesheet.
 * - `@page` uses `size: auto` so the browser picks A4 or US Letter. Margins of 8 mm (top/bottom) and 9 mm
 *   (left/right) leave a printable area of at least 192 x 261.4 mm on both A4 (210 x 297) and Letter
 *   (215.9 x 279.4), which holds the 190 x 260 mm worksheet at 1:1.
 * - Everything except the worksheet is hidden. The SVG keeps its viewBox, so `max-width` and `max-height`
 *   shrink it uniformly. Its natural size is 190 x 260 mm, so it is never scaled above 1:1.
 */
export const PRINT_CSS = `
.card-printer__sheet { background: #fff; }
.card-printer__sheet svg { display: block; width: auto; height: auto; max-width: 100%; border: 1px solid #000; }
.card-printer__button:focus-visible { outline: 3px solid #000; outline-offset: 3px; }
@media print {
  @page { size: auto; margin: 8mm 9mm; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body * { visibility: hidden; }
  .card-printer__sheet, .card-printer__sheet * { visibility: visible; }
  .card-printer__sheet { position: absolute; top: 0; left: 0; margin: 0; padding: 0; }
  .card-printer__sheet svg { border: 0; max-width: 100%; max-height: 100vh; break-inside: avoid; page-break-inside: avoid; }
}
`;

export function CardPrinter(): JSX.Element {
  const svg = useMemo(() => renderWorksheet(CARD_LAYOUT), []);
  return (
    <section className="card-printer" aria-label="Printable card">
      <style>{PRINT_CSS}</style>
      <p>Print this page on plain white paper at 100 percent scale (no "fit to page"). Then shade one box per row with a dark pencil or pen.</p>
      <button type="button" className="card-printer__button" onClick={() => window.print()}>
        Print card
      </button>
      <div className="card-printer__sheet" dangerouslySetInnerHTML={{ __html: svg }} />
    </section>
  );
}

export default CardPrinter;
