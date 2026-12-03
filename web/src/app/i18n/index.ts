/**
 * UI texts in English and German (AP31). Components use `useT()` (and `useLanguage()` for the
 * formatters); code outside React uses `currentTexts()`. No provider needed: the language lives
 * in a small external store (language.ts), so every screen also works when rendered alone.
 */
import { useSyncExternalStore } from 'react';
import { de } from './de';
import { en, type Catalog } from './en';
import { currentLanguage, subscribeLanguage, type Language } from './language';

export type { Catalog } from './en';
export * from './language';
export { plural } from './plural';

export function texts(lang: Language): Catalog {
  return lang === 'de' ? de : en;
}

/** Texts for the language in effect right now (for code outside components). */
export function currentTexts(): Catalog {
  return texts(currentLanguage());
}

export function useLanguage(): Language {
  return useSyncExternalStore(subscribeLanguage, currentLanguage, currentLanguage);
}

export function useT(): Catalog {
  return texts(useLanguage());
}
