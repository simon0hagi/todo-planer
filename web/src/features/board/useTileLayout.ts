/**
 * Kachel-Layout des Boards (W23): misst Breite des Boards und Höhe jeder Kachel
 * (`data-board-tile` = Schlüssel) und verteilt die Kacheln in Abschnittsreihenfolge auf die gerade
 * kürzeste Spalte. Die DOM-Reihenfolge bleibt die Abschnittsreihenfolge; die Kacheln werden nur
 * positioniert. Neu verteilt wird bei jeder Größenänderung (ResizeObserver) und nach jedem
 * Zeichnen; während des Ziehens bleibt die Spaltenzuordnung fest.
 */
import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react';
import { placeTiles, TILE_GAP, tileColumnCount } from './logic';

/** Tailwind `sm` (40rem): darunter eine Spalte untereinander. */
const SM_QUERY = '(min-width: 40rem)';

function subscribeSm(listener: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia(SM_QUERY);
  mq.addEventListener('change', listener);
  return () => mq.removeEventListener('change', listener);
}

function getSm(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(SM_QUERY).matches;
}

interface Frozen {
  columns: number;
  byKey: ReadonlyMap<string, number>;
}

function measure(container: HTMLElement): { width: number; heights: Record<string, number> } {
  const heights: Record<string, number> = {};
  for (const tile of container.querySelectorAll<HTMLElement>('[data-board-tile]')) {
    const key = tile.dataset.boardTile;
    if (key !== undefined) heights[key] = tile.offsetHeight;
  }
  return { width: container.clientWidth, heights };
}

function sameHeights(a: Record<string, number>, b: Record<string, number>): boolean {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

export interface TileLayout {
  /** Mehr als eine Spalte: Kacheln liegen absolut; sonst normal untereinander. */
  columns: number;
  containerStyle: CSSProperties | undefined;
  tileStyle: (key: string) => CSSProperties | undefined;
}

export function useTileLayout(containerRef: RefObject<HTMLElement | null>, keys: readonly string[], dragging: boolean): TileLayout {
  const wide = useSyncExternalStore(subscribeSm, getSm, () => false);
  const [width, setWidth] = useState(0);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [frozen, setFrozen] = useState<Frozen | null>(null);
  const [, setTick] = useState(0);

  const columns = wide ? tileColumnCount(width) : 1;
  const hs = keys.map((k) => heights[k] ?? 0);
  const fixed =
    dragging && frozen !== null && frozen.columns === columns && keys.every((k) => frozen.byKey.has(k))
      ? keys.map((k) => frozen.byKey.get(k) as number)
      : null;
  const layout = placeTiles(hs, columns, TILE_GAP, fixed);
  const keyList = keys.join('\n');

  // Größenänderungen von Board und Kacheln (Abhaken, Hinzufügen, Unteraufgaben auf/zu, Fenster).
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setTick((t) => t + 1));
    observer.observe(el);
    for (const tile of el.querySelectorAll('[data-board-tile]')) observer.observe(tile);
    return () => observer.disconnect();
  }, [containerRef, keyList]);

  // Nach jedem Zeichnen messen; geändert wird der Zustand nur, wenn sich etwas geändert hat.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const m = measure(el);
    if (m.width !== width) setWidth(m.width);
    if (!sameHeights(m.heights, heights)) {
      setHeights(m.heights);
      return;
    }
    if (!dragging) {
      if (frozen !== null) setFrozen(null);
      return;
    }
    // Ziehbeginn: einmal neu verteilt (samt neu erschienener Kachel „Ohne Abschnitt“), dann fest.
    if (frozen === null && m.width === width) {
      const placed = placeTiles(
        keys.map((k) => m.heights[k] ?? 0),
        columns,
      );
      setFrozen({ columns, byKey: new Map(keys.map((k, i) => [k, placed.placements[i]?.column ?? 0])) });
    }
    // `keys` ist bei jedem Zeichnen neu: gemessen wird also nach jedem Zeichnen (Inhalt der Kacheln).
  }, [containerRef, width, heights, dragging, frozen, keys, columns]);

  const colWidth = columns > 1 ? (width - (columns - 1) * TILE_GAP) / columns : 0;
  return {
    columns,
    containerStyle: columns > 1 ? { position: 'relative', height: layout.height } : undefined,
    tileStyle: (key) => {
      if (columns <= 1) return undefined;
      const i = keys.indexOf(key);
      const p = layout.placements[i];
      if (!p) return undefined;
      return { position: 'absolute', top: p.top, left: p.column * (colWidth + TILE_GAP), width: colWidth };
    },
  };
}
