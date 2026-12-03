/**
 * UI language (W26, UI-GUIDE "Requirements for AP31"): English or German.
 *
 * The choice ("system", "de", "en") is per device in `localStorage` under `todo.language` and is
 * not synced. "system" follows the first preferred language of the browser: German if it starts
 * with `de`, otherwise English. No i18n library.
 */

export type Language = 'de' | 'en';
export type LanguageChoice = 'system' | Language;

export const LANGUAGE_KEY = 'todo.language';
export const LANGUAGE_CHOICES: readonly LanguageChoice[] = ['system', 'de', 'en'];

/** Pure rule shared with Android: an explicit choice wins, otherwise the first system tag decides. */
export function resolveLanguage(choice: LanguageChoice, systemTags: readonly string[]): Language {
  if (choice === 'de' || choice === 'en') return choice;
  const first = (systemTags[0] ?? '').trim().toLowerCase();
  return first === 'de' || first.startsWith('de-') || first.startsWith('de_') ? 'de' : 'en';
}

export function readLanguageChoice(): LanguageChoice {
  try {
    const v = globalThis.localStorage?.getItem(LANGUAGE_KEY);
    return v === 'de' || v === 'en' || v === 'system' ? v : 'system';
  } catch {
    return 'system';
  }
}

/** Preferred languages of the browser, most preferred first. */
export function systemLanguageTags(): string[] {
  const nav = globalThis.navigator as Navigator | undefined;
  if (!nav) return [];
  const list = Array.isArray(nav.languages) ? nav.languages.filter((t) => typeof t === 'string' && t !== '') : [];
  if (list.length > 0) return [...list];
  return typeof nav.language === 'string' && nav.language !== '' ? [nav.language] : [];
}

// Fallback when `localStorage` is missing or throws (e.g. blocked storage): keeps the switch
// working until reload. Only set while storage can't be written.
let memoryChoice: LanguageChoice | null = null;

/** The choice in effect: the stored one, or one that could not be stored. */
export function languageChoice(): LanguageChoice {
  return memoryChoice ?? readLanguageChoice();
}

/** The language the UI shows right now. */
export function currentLanguage(): Language {
  return resolveLanguage(languageChoice(), systemLanguageTags());
}

const listeners = new Set<() => void>();
let windowHooked = false;

function notify(): void {
  applyDocumentLanguage();
  for (const listener of [...listeners]) listener();
}

/** For `useSyncExternalStore`: other tabs (storage) and browser language changes notify too. */
export function subscribeLanguage(listener: () => void): () => void {
  listeners.add(listener);
  if (!windowHooked && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    windowHooked = true;
    window.addEventListener('storage', (e) => {
      if (e.key === null || e.key === LANGUAGE_KEY) notify();
    });
    window.addEventListener('languagechange', notify);
  }
  return () => listeners.delete(listener);
}

/** Stores the choice and applies it at once (no reload, no data loss). */
export function writeLanguageChoice(choice: LanguageChoice): void {
  try {
    const storage = globalThis.localStorage as Storage | undefined;
    if (!storage) throw new Error('no localStorage');
    if (choice === 'system') storage.removeItem(LANGUAGE_KEY);
    else storage.setItem(LANGUAGE_KEY, choice);
    memoryChoice = null;
  } catch {
    // Without storage the choice is lost on reload; the UI still switches.
    memoryChoice = choice;
  }
  notify();
}

/** `<html lang>` and the manifest link follow the UI language. */
export function applyDocumentLanguage(): void {
  if (typeof document === 'undefined') return;
  const lang = currentLanguage();
  document.documentElement.lang = lang;
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (manifest) {
    const href = lang === 'de' ? '/manifest.de.webmanifest' : '/manifest.webmanifest';
    if (manifest.getAttribute('href') !== href) manifest.setAttribute('href', href);
  }
}
