import { describe, expect, it } from 'vitest';
import { correctedCardUrl, sampleCardUrl, SAMPLE_CARDS, sourceKey, sourceName, sourceShortName } from './App';

describe('sampleCardUrl', () => {
  it('joins the Vite base and the bundled sample path', () => {
    expect(sampleCardUrl('/')).toBe('/demo/sample-card.png');
    expect(sampleCardUrl('/app/')).toBe('/app/demo/sample-card.png');
    expect(sampleCardUrl('/app')).toBe('/app/demo/sample-card.png');
  });
});

describe('correctedCardUrl', () => {
  it('joins the Vite base and the bundled corrected-card path', () => {
    expect(correctedCardUrl('/')).toBe('/demo/corrected-card.png');
    expect(correctedCardUrl('/app')).toBe('/app/demo/corrected-card.png');
  });
});

describe('home sample cards and source names', () => {
  it('offers the two cards with the specified programs and bundled images', () => {
    expect(SAMPLE_CARDS.map((c) => `${c.title} — ${c.program}`)).toEqual([
      'Original card — Forward, Repeat Previous, Forward',
      'Corrected card — Forward, Turn Right, Forward',
    ]);
    expect(SAMPLE_CARDS.map((c) => c.url('/'))).toEqual(['/demo/sample-card.png', '/demo/corrected-card.png']);
  });

  it('names a sample by its label and an upload by its file name', () => {
    expect(sourceName({ kind: 'sample', id: 'corrected', title: 'Corrected card', label: 'Corrected card — X' })).toBe('Corrected card — X');
    expect(sourceName({ kind: 'upload', fileName: 'mine.jpg' })).toBe('Your photo: mine.jpg');
  });

  it('gives a short name and a distinct key for each source', () => {
    const a = { kind: 'sample', id: 'original', title: 'Original card', label: 'Original card — X' } as const;
    const b = { kind: 'sample', id: 'corrected', title: 'Corrected card', label: 'Corrected card — X' } as const;
    const u = { kind: 'upload', fileName: 'mine.jpg' } as const;
    expect(sourceShortName(a)).toBe('Original card');
    expect(sourceShortName(u)).toBe('mine.jpg');
    expect(new Set([sourceKey(a), sourceKey(b), sourceKey(u)]).size).toBe(3);
  });
});
