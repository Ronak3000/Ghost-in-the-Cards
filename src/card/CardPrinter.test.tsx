import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CardPrinter, PRINT_CSS } from './CardPrinter';

describe('CardPrinter', () => {
  it('renders a Print card button and the worksheet preview', () => {
    const html = renderToStaticMarkup(<CardPrinter />);
    expect(html).toContain('<button type="button"');
    expect(html).toContain('Print card');
    expect(html).toContain('<svg');
    expect(html).toContain('viewBox="0 0 190 260"');
  });

  it('print stylesheet hides other content, uses auto page size, and never enlarges', () => {
    expect(PRINT_CSS).toContain('@page { size: auto;');
    expect(PRINT_CSS).toContain('body * { visibility: hidden; }');
    expect(PRINT_CSS).toContain('max-width: 100%');
    expect(PRINT_CSS).not.toMatch(/transform:\s*scale|zoom:/);
    expect(PRINT_CSS).toContain(':focus-visible');
  });
});
