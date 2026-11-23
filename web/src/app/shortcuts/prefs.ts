/** Einstellung „Einzeltasten-Kürzel“ (WCAG 2.1.4): nur dieser Browser, `localStorage`, Vorgabe an. */
import { useSyncExternalStore } from 'react';
import { readPref, writePref } from '../../features/shared/useLocalPref';

const KEY = 'shortcuts.single';
const listeners = new Set<() => void>();

export function singleKeysEnabled(): boolean {
  return readPref(KEY) !== 'off';
}

export function setSingleKeysEnabled(on: boolean): void {
  writePref(KEY, on ? 'on' : 'off');
  for (const l of [...listeners]) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function useSingleKeyShortcuts(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, singleKeysEnabled, () => true);
  return [on, setSingleKeysEnabled];
}
