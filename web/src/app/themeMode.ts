/** Heller/dunkler/System-Modus (S6), pro Gerät im `localStorage`, als `data-theme` auf `<html>`. */
import { useCallback, useState } from 'react';

export type ThemeMode = 'system' | 'light' | 'dark';
const KEY = 'todo-planer.theme';

export function readThemeMode(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function applyThemeMode(mode: ThemeMode): void {
  const root = document.documentElement;
  if (mode === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', mode);
}

export function useThemeMode(): [ThemeMode, (mode: ThemeMode) => void] {
  const [mode, setMode] = useState<ThemeMode>(readThemeMode);
  const set = useCallback((next: ThemeMode) => {
    setMode(next);
    applyThemeMode(next);
    try {
      if (next === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch {
      // Gilt dann nur bis zum Neuladen.
    }
  }, []);
  return [mode, set];
}
