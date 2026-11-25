import { describe, expect, it } from 'vitest';
import { descriptionExcerpt, splitExcerpt } from './excerpt';

describe('Beschreibungsauszug (W13)', () => {
  it('leere oder nur Leerraum → kein Auszug', () => {
    expect(descriptionExcerpt('', 'list')).toBeNull();
    expect(descriptionExcerpt('  \n\n \t', 'board')).toBeNull();
  });

  it('gewöhnlicher Text wird eine Zeile, Umbrüche und Leerzeichen zusammengefasst', () => {
    expect(descriptionExcerpt('Erst  das\nund   dann\n\ndas', 'list')).toEqual({ lines: ['Erst das und dann das'], list: false });
    expect(descriptionExcerpt('Kurz', 'board')).toEqual({ lines: ['Kurz'], list: false });
  });

  it('Aufzählungen behalten ihre Zeilen, Text davor bildet eine Zeile für sich', () => {
    const text = 'Einkaufen für\ndas Fest:\n- Brot\n  * Käse\n• Wein\n\n1. Kerzen\nDanach aufräumen';
    expect(splitExcerpt(text)).toEqual({
      lines: ['Einkaufen für das Fest:', '- Brot', '* Käse', '• Wein', '1. Kerzen', 'Danach aufräumen'],
      list: true,
      cut: false,
    });
  });

  it('Listen zeigen bis zu drei, das Board bis zu vier Zeilen; die letzte endet mit „…“', () => {
    const text = '- a\n- b\n- c\n- d\n- e';
    expect(descriptionExcerpt(text, 'list')).toEqual({ lines: ['- a', '- b', '- c…'], list: true });
    expect(descriptionExcerpt(text, 'board')).toEqual({ lines: ['- a', '- b', '- c', '- d…'], list: true });
    expect(descriptionExcerpt('- a\n- b\n- c', 'list')).toEqual({ lines: ['- a', '- b', '- c'], list: true });
  });

  it('kein Aufzählungszeichen ohne Leerzeichen dahinter', () => {
    expect(descriptionExcerpt('-5 Grad\n2.5 kg', 'list')).toEqual({ lines: ['-5 Grad 2.5 kg'], list: false });
  });

  it('höchstens 200 Zeichen; abgeschnitten endet mit „…“', () => {
    const long = 'x'.repeat(250);
    const ex = descriptionExcerpt(long, 'list');
    expect(ex?.lines).toEqual([`${'x'.repeat(200)}…`]);
    // Emojis zählen als ein Zeichen.
    const emoji = '😀'.repeat(201);
    expect(Array.from(descriptionExcerpt(emoji, 'list')?.lines[0] ?? '')).toHaveLength(201);
  });
});
