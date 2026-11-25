/** @vitest-environment jsdom */
/** Ausschlussregel: soll dieser Tastendruck ein Kürzel auslösen? */
import { afterEach, describe, expect, it } from 'vitest';
import { isSaveShortcut, isTextEntryTarget, shortcutKind, type KeyEventLike, type ShortcutContext } from './rules';

const ctx: ShortcutContext = { singleKeysEnabled: true, dialogOpen: false, paletteOpen: false };

function key(k: string, patch: Partial<KeyEventLike> = {}): KeyEventLike {
  return { key: k, ctrlKey: false, altKey: false, metaKey: false, repeat: false, isComposing: false, target: document.body, ...patch };
}

/** Baut ein Element samt Kind (ohne innerHTML) und hängt es ans Dokument. */
function el(tag: string, attrs: Record<string, string> = {}, child?: { tag: string; attrs?: Record<string, string> }): HTMLElement {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (child) {
    const inner = document.createElement(child.tag);
    for (const [k, v] of Object.entries(child.attrs ?? {})) inner.setAttribute(k, v);
    node.append(inner);
  }
  document.body.append(node);
  return node;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('Einzeltasten', () => {
  it('greifen auf neutralem Grund', () => {
    expect(shortcutKind(key('q'), ctx)).toBe('single');
    expect(shortcutKind(key('?', { shiftKey: true }), ctx)).toBe('single');
    expect(shortcutKind(key('e', { target: el('button') }), ctx)).toBe('single');
    expect(shortcutKind(key('j', { target: el('input', { type: 'checkbox' }) }), ctx)).toBe('single');
  });

  it.each<[string, () => HTMLElement]>([
    ['Eingabefeld', () => el('input', { type: 'text' })],
    ['Eingabefeld ohne Typ', () => el('input')],
    ['Suchfeld', () => el('input', { type: 'search' })],
    ['Textbereich', () => el('textarea')],
    ['Auswahlliste', () => el('select')],
    ['contenteditable', () => el('div', { contenteditable: 'true' })],
    ['Kind eines contenteditable', () => el('div', { contenteditable: '' }, { tag: 'span' })],
    ['offenes Menü', () => (el('div', { role: 'menu' }, { tag: 'button', attrs: { role: 'menuitem' } }).firstElementChild as HTMLElement)],
  ])('greifen nicht in %s', (_name, make) => {
    expect(shortcutKind(key('q', { target: make() }), ctx)).toBeNull();
  });

  it('contenteditable="false" ist kein Textfeld', () => {
    const target = el('div', { contenteditable: 'false' });
    expect(isTextEntryTarget(target)).toBe(false);
    expect(shortcutKind(key('q', { target }), ctx)).toBe('single');
  });

  it('greifen nicht bei offenem Dialog', () => {
    expect(shortcutKind(key('q'), { ...ctx, dialogOpen: true })).toBeNull();
  });

  it('greifen nicht mit Strg, Alt oder Meta', () => {
    expect(shortcutKind(key('q', { ctrlKey: true }), ctx)).toBeNull();
    expect(shortcutKind(key('q', { altKey: true }), ctx)).toBeNull();
    expect(shortcutKind(key('q', { metaKey: true }), ctx)).toBeNull();
  });

  it('greifen nicht bei gehaltener Taste, Texteingabe-Komposition und schon behandeltem Ereignis', () => {
    expect(shortcutKind(key('q', { repeat: true }), ctx)).toBeNull();
    expect(shortcutKind(key('q', { isComposing: true }), ctx)).toBeNull();
    expect(shortcutKind(key('q', { defaultPrevented: true }), ctx)).toBeNull();
  });

  it('greifen nicht, wenn die Einstellung aus ist', () => {
    expect(shortcutKind(key('q'), { ...ctx, singleKeysEnabled: false })).toBeNull();
  });
});

describe('Strg/⌘+K', () => {
  it('greift mit Strg und mit Meta, auch in Textfeldern', () => {
    expect(shortcutKind(key('k', { ctrlKey: true }), ctx)).toBe('palette');
    expect(shortcutKind(key('k', { metaKey: true }), ctx)).toBe('palette');
    expect(shortcutKind(key('K', { ctrlKey: true, target: el('input', { type: 'text' }) }), ctx)).toBe('palette');
    expect(shortcutKind(key('k', { ctrlKey: true, target: el('textarea') }), ctx)).toBe('palette');
    expect(shortcutKind(key('k', { ctrlKey: true, target: el('div', { contenteditable: 'true' }) }), ctx)).toBe('palette');
  });

  it('greift auch bei ausgeschalteten Einzeltasten', () => {
    expect(shortcutKind(key('k', { ctrlKey: true }), { ...ctx, singleKeysEnabled: false })).toBe('palette');
  });

  it('greift nicht in einem anderen Dialog, schließt aber die offene Palette', () => {
    expect(shortcutKind(key('k', { ctrlKey: true }), { ...ctx, dialogOpen: true })).toBeNull();
    expect(shortcutKind(key('k', { ctrlKey: true }), { ...ctx, dialogOpen: true, paletteOpen: true })).toBe('palette');
  });

  it('greift nicht bei gehaltener Taste, Komposition, Alt oder Umschalt', () => {
    expect(shortcutKind(key('k', { ctrlKey: true, repeat: true }), ctx)).toBeNull();
    expect(shortcutKind(key('k', { ctrlKey: true, isComposing: true }), ctx)).toBeNull();
    expect(shortcutKind(key('k', { ctrlKey: true, altKey: true }), ctx)).toBeNull();
    expect(shortcutKind(key('k', { ctrlKey: true, shiftKey: true }), ctx)).toBeNull();
  });
});

describe('Speichern per Strg+Enter (W12)', () => {
  it('Strg+Enter und ⌘+Enter speichern, auch im Textbereich', () => {
    expect(isSaveShortcut(key('Enter', { ctrlKey: true }))).toBe(true);
    expect(isSaveShortcut(key('Enter', { metaKey: true, target: el('textarea') }))).toBe(true);
  });

  it('Enter allein, andere Tasten und weitere Modifikatoren nicht', () => {
    expect(isSaveShortcut(key('Enter'))).toBe(false);
    expect(isSaveShortcut(key('Enter', { ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isSaveShortcut(key('Enter', { ctrlKey: true, altKey: true }))).toBe(false);
    expect(isSaveShortcut(key('Enter', { ctrlKey: true, isComposing: true }))).toBe(false);
    expect(isSaveShortcut(key('s', { ctrlKey: true }))).toBe(false);
  });
});
