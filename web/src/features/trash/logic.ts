/**
 * Hilfen des Papierkorbs (O18, UI-LEITFADEN „Vorgaben für AP20“): Zeilen aus `trashView` mit den
 * Nebenangaben, Texte für Wiederherstellen und Bestätigungen. Reine Funktionen.
 */
import {
  deletionGroup,
  restoreCascade,
  trashView,
  type AppRecord,
  type DataSnapshot,
  type Id,
  type Instant,
  type LocalDate,
  type Project,
  type RecordRef,
  type Task,
  type TrashEntry,
} from '../../core';
import { formatAbsoluteDate, formatInstant, formatRelativeDate } from '../shared/format';
import { localDate } from '../../core/time';

/** Einträge je Seite; kurz vor dem Ende kommt die nächste Seite dazu (wie in „Erledigt“). */
export const PAGE_SIZE = 50;

export const TRASH_HINT = 'Gelöschtes bleibt 30 Tage im Papierkorb.';
export const TRASH_EMPTY = 'Der Papierkorb ist leer';

export interface TrashRow {
  entry: TrashEntry;
  /** Titel der Aufgabe bzw. Name des Projekts. */
  title: string;
  /** Nur bei Aufgaben: Projektname oder `null` für „Eingang“. */
  projectName: string | null;
  /** Nur bei Unteraufgaben: Titel der Elternaufgabe, falls bekannt. */
  parentTitle: string | null;
  /** Aufgabe: Unteraufgaben in der Gruppe; Projekt: Aufgaben in der Gruppe. */
  count: number;
  /** Projekt: Farbschlüssel. */
  color: string | null;
}

function firstById<T extends { id: Id }>(list: readonly T[]): Map<Id, T> {
  const map = new Map<Id, T>();
  for (const r of list) if (!map.has(r.id)) map.set(r.id, r);
  return map;
}

/** Zeilen des Papierkorbs in der Reihenfolge von `trashView`. */
export function trashRows(snapshot: DataSnapshot, now: Instant): TrashRow[] {
  const tasks = firstById(snapshot.tasks);
  const projects = firstById(snapshot.projects);
  const rows: TrashRow[] = [];
  for (const entry of trashView(snapshot, now)) {
    const group = deletionGroup(snapshot, entry.id);
    if (entry.kind === 'project') {
      const p = projects.get(entry.id) as Project | undefined;
      if (!p) continue;
      rows.push({
        entry,
        title: p.name,
        projectName: null,
        parentTitle: null,
        count: group.filter((r) => r.type === 'task').length,
        color: p.color,
      });
      continue;
    }
    const t = tasks.get(entry.id) as Task | undefined;
    if (!t) continue;
    const project = t.projectId === null ? undefined : projects.get(t.projectId);
    const parent = t.parentId === null ? undefined : tasks.get(t.parentId);
    const groupTasks = new Set(group.filter((r) => r.type === 'task').map((r) => r.id));
    const subtasks = snapshot.tasks.filter((s) => s.parentId === t.id && groupTasks.has(s.id)).length;
    rows.push({
      entry,
      title: t.title,
      // Gelöschtes Projekt → nach „Robustheit“ im Eingang.
      projectName: project && !project.deleted ? project.name : null,
      parentTitle: parent ? parent.title : null,
      count: subtasks,
      color: null,
    });
  }
  return rows;
}

/** „Gelöscht <Zeit>“: heute und gestern mit Uhrzeit, sonst mit Datum. */
export function deletedText(at: Instant, today: LocalDate, zone: string): string {
  const d = localDate(at, zone);
  const rel = formatRelativeDate(d, today);
  if (rel === 'Heute' || rel === 'Gestern') return `Gelöscht ${formatInstant(at, today, zone)}`;
  return `Gelöscht ${formatAbsoluteDate(d, today)}`;
}

export function countText(n: number, one: string, many: string): string {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

/** Änderungen und Meldung für „Wiederherstellen“ (ein Schreibvorgang, ein Rückgängig-Schritt). */
export function restorePlan(snapshot: DataSnapshot, id: Id): { changes: AppRecord[]; message: string } {
  const changes = restoreCascade(snapshot, id);
  const root = snapshot.tasks.find((t) => t.id === id && t.deleted);
  let message = 'Wiederhergestellt';
  if (root && root.parentId !== null) {
    const parent = changes.find((c): c is Task => c.type === 'task' && c.id === root.parentId);
    if (parent) message = `Wiederhergestellt, mit „${parent.title}“`;
  }
  return { changes, message };
}

/** Alle Datensätze der Gruppen der genannten Einträge, jeder einmal (für „Papierkorb leeren“). */
export function purgeRefs(snapshot: DataSnapshot, ids: readonly Id[]): RecordRef[] {
  const refs = new Map<string, RecordRef>();
  for (const id of ids) for (const r of deletionGroup(snapshot, id)) refs.set(`${r.type}\u0000${r.id}`, r);
  return [...refs.values()];
}

export function confirmPurgeText(title: string): string {
  return `„${title}“ endgültig löschen? Das lässt sich nicht rückgängig machen.`;
}

export function confirmEmptyText(n: number): string {
  const what = n === 1 ? 'Den einen Eintrag' : `Alle ${n} Einträge`;
  return `${what} endgültig löschen? Das lässt sich nicht rückgängig machen.`;
}
