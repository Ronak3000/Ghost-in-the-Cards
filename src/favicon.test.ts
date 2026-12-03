// Task 10.14 regression: the page requested /favicon.ico and got a 404 because it declared no icon.
import { describe, expect, it } from 'vitest';
import indexHtml from '../index.html?raw';
import favicon from '../public/favicon.svg?raw';

describe('favicon', () => {
  it('index.html declares an icon that exists in public/, so the browser does not request a missing /favicon.ico', () => {
    expect(indexHtml).toMatch(/<link\s+rel="icon"[^>]*href="%BASE_URL%favicon\.svg"/);
    expect(favicon).toContain('<svg');
  });

  it('index.html is a complete document (closing html tag)', () => {
    expect(indexHtml.trimEnd().endsWith('</html>')).toBe(true);
  });
});
