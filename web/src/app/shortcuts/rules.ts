/**
 * Wann ein Tastendruck ein Kürzel auslösen darf (UI-LEITFADEN „Vorgaben für AP17“).
 * Reine Funktionen ohne Zugriff auf das Dokument, damit sie ohne Oberfläche getestet werden können.
 */

export interface KeyEventLike {
  /** `event.key`, nicht `code`: So passt `?` auch auf der deutschen Tastatur (Umschalt+ß). */
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  shiftKey?: boolean;
  repeat: boolean;
  isComposing: boolean;
  defaultPrevented?: boolean;
  target: EventTarget | null;
}

export interface ShortcutContext {
  /** Einstellung „Einzeltasten-Kürzel“. */
  singleKeysEnabled: boolean;
  /** Irgendein Dialog (auch Editor, Befehlspalette, Kürzel-Übersicht) ist offen. */
  dialogOpen: boolean;
  /** Die Befehlspalette ist offen (sie zählt auch als Dialog). */
  paletteOpen: boolean;
}

/**
 * - `palette`: `Strg/⌘+K` – öffnet oder schließt die Befehlspalette.
 * - `single`: Taste ohne Modifikator; welche Taste, entscheidet der Aufrufer.
 * - `null`: kein Kürzel, der Tastendruck bleibt unberührt.
 */
export type ShortcutKind = 'palette' | 'single' | null;

/** Eingabetypen, in die man keinen Text tippt: Kürzel dürfen dort greifen. */
const NON_TEXT_INPUT_TYPES = new Set(['button', 'checkbox', 'radio', 'submit', 'reset', 'image', 'file', 'color', 'range']);

function isElement(target: EventTarget | null): target is Element {
  return typeof target === 'object' && target !== null && 'tagName' in target && 'closest' in target;
}

/** Fokus in Eingabefeld, Textbereich, Auswahlliste, `contenteditable` oder offenem Menü. */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!isElement(target)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  if (tag === 'input') return !NON_TEXT_INPUT_TYPES.has((target.getAttribute('type') ?? 'text').toLowerCase());
  // `isContentEditable` kennt nicht jede Umgebung (z. B. jsdom): Attribut selbst prüfen.
  const editable = target.closest('[contenteditable]');
  if (editable && (editable.getAttribute('contenteditable') ?? '').toLowerCase() !== 'false') return true;
  // Offenes Menü, Auswahl- oder Textfeld-Rolle: dort gelten deren eigene Tasten.
  return target.closest('[role="menu"], [role="listbox"], [role="textbox"], [role="combobox"]') !== null;
}

/**
 * `Strg+Enter` bzw. `⌘+Enter` speichert in Dialogen aus jedem Feld heraus (W12, AP27). `Enter` allein
 * bleibt in der Beschreibung ein Zeilenumbruch.
 */
export function isSaveShortcut(e: Pick<KeyEventLike, 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey' | 'isComposing'>): boolean {
  return e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !e.isComposing;
}

export function shortcutKind(e: KeyEventLike, ctx: ShortcutContext): ShortcutKind {
  if (e.defaultPrevented || e.repeat || e.isComposing) return null;

  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
    // Greift auch in Textfeldern; in einem anderen Dialog nicht, in der Palette selbst schließt es sie.
    if (ctx.dialogOpen && !ctx.paletteOpen) return null;
    return 'palette';
  }

  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  if (!ctx.singleKeysEnabled) return null;
  if (ctx.dialogOpen) return null;
  if (isTextEntryTarget(e.target)) return null;
  return 'single';
}
