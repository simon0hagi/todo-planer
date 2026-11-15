/** Kleine Geräte-Einstellungen im `localStorage` (z. B. Sortierung je Ansicht). Fehler → Vorgabe. */
import { useCallback, useState } from 'react';

const PREFIX = 'todo-planer.pref.';

export function readPref(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

export function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // Nur Komfort: ohne Speicher gilt der Wert bis zum Neuladen.
  }
}

export function useLocalPref<T extends string>(key: string, allowed: readonly T[], fallback: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const stored = readPref(key);
    return stored !== null && (allowed as readonly string[]).includes(stored) ? (stored as T) : fallback;
  });
  const set = useCallback(
    (v: T) => {
      setValue(v);
      writePref(key, v);
    },
    [key],
  );
  return [value, set];
}
