/**
 * Kanban-Board einer Projektansicht (O5, AP14) – reine Logik ohne Oberfläche.
 *
 * Spalten = „Ohne Abschnitt“ und die Abschnitte nach `sortOrder` (aus `projectView`), Karten =
 * offene Aufgaben ohne Elternaufgabe nach `sortOrder`, `id`. Verschieben ändert `sectionId` und
 * `sortOrder` (LOGIC.md 6); Unteraufgaben übernehmen den neuen Abschnitt (DATA-MODEL.md).
 * Gleichlautend in android/app/.../ui/board/BoardLogic.kt.
 */
import { needsRenumber, projectView, renumber, sortOrderBetween, type DataSnapshot, type Id, type Section, type Task } from '../../core';
import { reorderChanges } from '../tasks/ordering';
import { currentTexts, type Catalog } from '../../app/i18n';

export interface BoardColumn {
  /** `null` = „Ohne Abschnitt“. */
  sectionId: Id | null;
  name: string;
  section: Section | null;
  tasks: Task[];
}

export interface BoardOptions {
  /** „Ohne Abschnitt“ auch leer zeigen (als Ablage während des Ziehens). */
  showEmptyUnsectioned?: boolean;
  /** Column name for tasks without a section; defaults to the current UI language (AP31). */
  unsectionedName?: string;
}

/**
 * Alle Spalten in Anzeige-Reihenfolge. „Ohne Abschnitt“ erscheint, wenn dort Aufgaben liegen,
 * wenn das Projekt keine Abschnitte hat oder wenn `showEmptyUnsectioned` gesetzt ist.
 */
export function buildBoard(
  snapshot: DataSnapshot,
  lookup: { tasks: ReadonlyMap<Id, Task>; sections: ReadonlyMap<Id, Section> },
  projectId: Id,
  options: BoardOptions = {},
): BoardColumn[] {
  const view = projectView(snapshot, projectId);
  const columns: BoardColumn[] = [];
  for (const group of view.sections) {
    const tasks = group.tasks.map((t) => lookup.tasks.get(t.taskId)).filter((t): t is Task => t !== undefined);
    if (group.sectionId === null) {
      columns.push({ sectionId: null, name: options.unsectionedName ?? currentTexts().editor.noSection, section: null, tasks });
    } else {
      const section = lookup.sections.get(group.sectionId);
      if (section) columns.push({ sectionId: section.id, name: section.name, section, tasks });
    }
  }
  const first = columns[0];
  const hasSections = columns.length > 1;
  if (first && first.sectionId === null && first.tasks.length === 0 && hasSections && !options.showEmptyUnsectioned) {
    columns.shift();
  }
  return columns;
}

/** Ziel beim Verschieben: Spalte und Platz in der Zielspalte **ohne** die verschobene Karte. */
export interface CardTarget {
  sectionId: Id | null;
  /** `'end'` = ans Ende der Spalte (Verschieben ohne Ziel-Position). */
  index: number | 'end';
}

function columnOf(columns: readonly BoardColumn[], taskId: Id): BoardColumn | undefined {
  return columns.find((c) => c.tasks.some((t) => t.id === taskId));
}

/**
 * Geänderte Datensätze, wenn die Karte `taskId` an `target` rückt. `columns` sind die Spalten
 * wie angezeigt (mit „Ohne Abschnitt“, falls dorthin verschoben wird). Unbekannte Karte oder
 * Spalte bzw. keine Änderung → leere Liste.
 */
export function moveCardChanges(snapshot: DataSnapshot, columns: readonly BoardColumn[], taskId: Id, target: CardTarget): Task[] {
  const from = columnOf(columns, taskId);
  const moved = from?.tasks.find((t) => t.id === taskId);
  if (!from || !moved) return [];
  const to = columns.find((c) => c.sectionId === target.sectionId);
  if (!to) return [];

  if (to === from) {
    const index = target.index === 'end' ? from.tasks.length - 1 : target.index;
    return reorderChanges(from.tasks, taskId, index);
  }

  const rest = to.tasks;
  const index = target.index === 'end' ? rest.length : Math.max(0, Math.min(rest.length, target.index));
  const before = index > 0 ? (rest[index - 1] as Task).sortOrder : null;
  const after = index < rest.length ? (rest[index] as Task).sortOrder : null;
  const changes: Task[] = [];
  if (needsRenumber(before, after)) {
    const ordered = [...rest.slice(0, index), moved, ...rest.slice(index)];
    const values = renumber(ordered.length);
    ordered.forEach((t, i) => {
      const sortOrder = values[i] as number;
      if (t.id === taskId) changes.push({ ...t, sectionId: target.sectionId, sortOrder });
      else if (t.sortOrder !== sortOrder) changes.push({ ...t, sortOrder });
    });
  } else {
    changes.push({ ...moved, sectionId: target.sectionId, sortOrder: sortOrderBetween(before, after) });
  }

  // Unteraufgaben ziehen mit (auch erledigte), soweit sie nicht schon passen.
  for (const s of snapshot.tasks) {
    if (s.deleted || s.parentId !== taskId) continue;
    if (s.sectionId !== target.sectionId || s.projectId !== moved.projectId) {
      changes.push({ ...s, projectId: moved.projectId, sectionId: target.sectionId });
    }
  }
  return changes;
}

/** Ziel für „Nach oben/unten“ innerhalb der eigenen Spalte; am Rand → `null`. */
export function stepTarget(columns: readonly BoardColumn[], taskId: Id, delta: -1 | 1): CardTarget | null {
  const col = columnOf(columns, taskId);
  if (!col) return null;
  const i = col.tasks.findIndex((t) => t.id === taskId);
  const j = i + delta;
  if (j < 0 || j >= col.tasks.length) return null;
  return { sectionId: col.sectionId, index: j };
}

/**
 * Text für Rückgängig-Leiste und Bildschirmleser: „Verschoben nach „Erledigt“, Platz 2 von 5“.
 * `index` wie in `CardTarget`; die Zielspalte zählt die verschobene Karte mit.
 */
export function moveMessage(columns: readonly BoardColumn[], taskId: Id, target: CardTarget, t: Catalog = currentTexts()): string {
  const to = columns.find((c) => c.sectionId === target.sectionId);
  const name = to?.name ?? t.editor.noSection;
  const inside = to?.tasks.some((t) => t.id === taskId) ?? false;
  const count = (to?.tasks.length ?? 0) + (inside ? 0 : 1);
  const position = target.index === 'end' ? count : Math.max(0, Math.min(count - 1, target.index)) + 1;
  return inside ? t.board.moved(position, count) : t.board.movedTo(name, position, count);
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ColumnGeometry {
  sectionId: Id | null;
  rect: Rect;
  cards: { id: Id; rect: Rect }[];
}

/**
 * Ziel unter dem Zeiger: die Kachel unter dem Zeiger, sonst die nächstgelegene (Abstand zum Rand in
 * beide Richtungen, W23), und darin der Platz nach den Kartenmitten oberhalb des Zeigers (ohne die
 * gezogene Karte). Bei gleichem Abstand gewinnt die frühere Kachel.
 */
export function targetAt(columns: readonly ColumnGeometry[], point: { x: number; y: number }, draggedId: Id): CardTarget | null {
  let best: ColumnGeometry | null = null;
  let bestDist = Infinity;
  for (const col of columns) {
    const dx = point.x < col.rect.left ? col.rect.left - point.x : point.x > col.rect.right ? point.x - col.rect.right : 0;
    const dy = point.y < col.rect.top ? col.rect.top - point.y : point.y > col.rect.bottom ? point.y - col.rect.bottom : 0;
    const d = Math.hypot(dx, dy);
    if (d < bestDist) {
      best = col;
      bestDist = d;
    }
  }
  if (!best) return null;
  let index = 0;
  for (const card of best.cards) {
    if (card.id === draggedId) continue;
    if ((card.rect.top + card.rect.bottom) / 2 < point.y) index++;
  }
  return { sectionId: best.sectionId, index };
}

// ---------------------------------------------------------------------------
// Kacheln wie Google Keep (W23)
// ---------------------------------------------------------------------------

/** Mindestbreite einer Kachel (bisher `sm:basis-72`) und Abstand zwischen den Kacheln, in px. */
export const TILE_MIN_WIDTH = 288;
export const TILE_GAP = 12;

/** Spaltenzahl n = max(1, ⌊(B + 12) / (288 + 12)⌋) bei Breite B. */
export function tileColumnCount(width: number): number {
  if (!Number.isFinite(width) || width <= 0) return 1;
  return Math.max(1, Math.floor((width + TILE_GAP) / (TILE_MIN_WIDTH + TILE_GAP)));
}

export interface TilePlacement {
  column: number;
  top: number;
}

/**
 * Verteilt Kacheln mit den Höhen `heights` (in Abschnittsreihenfolge) auf `columns` Spalten: jede
 * Kachel kommt in die gerade kürzeste Spalte, bei Gleichstand in die linke. Mit `fixed` (eine
 * Spalte je Kachel, z. B. während des Ziehens) bleibt die Zuordnung, nur die Lage innerhalb der
 * Spalte folgt den Höhen. Liefert Lage je Kachel und die Gesamthöhe.
 */
export function placeTiles(
  heights: readonly number[],
  columns: number,
  gap: number = TILE_GAP,
  fixed: readonly number[] | null = null,
): { placements: TilePlacement[]; height: number } {
  const n = Math.max(1, Math.floor(columns));
  const bottoms = new Array<number>(n).fill(0);
  const useFixed = fixed !== null && fixed.length === heights.length && fixed.every((c) => Number.isInteger(c) && c >= 0 && c < n);
  const placements = heights.map((h, i) => {
    let column = 0;
    if (useFixed) {
      column = fixed[i] as number;
    } else {
      for (let c = 1; c < n; c++) if ((bottoms[c] as number) < (bottoms[column] as number)) column = c;
    }
    const top = bottoms[column] as number;
    bottoms[column] = top + Math.max(h, 0) + gap;
    return { column, top };
  });
  const tallest = Math.max(...bottoms);
  return { placements, height: heights.length === 0 ? 0 : Math.max(tallest - gap, 0) };
}

/** Ändert das Ziel nichts an der Lage der Karte? */
export function isNoOp(columns: readonly BoardColumn[], taskId: Id, target: CardTarget): boolean {
  const from = columnOf(columns, taskId);
  if (!from || from.sectionId !== target.sectionId) return false;
  const i = from.tasks.findIndex((t) => t.id === taskId);
  const index = target.index === 'end' ? from.tasks.length - 1 : target.index;
  return Math.max(0, Math.min(from.tasks.length - 1, index)) === i;
}
