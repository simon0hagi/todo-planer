/**
 * Dauer: Eingabe in Stunden, Summe der Unteraufgaben, Restzeit im Planer – LOGIC.md Abschnitt 18 (W16).
 */
import type { DataSnapshot, Id, Task } from './model';
import { indexTasks } from './views';

/** Ergebnis von `parseDuration`: Minuten, `null` (leer = keine Dauer) oder `'invalid'`. */
export type ParsedDuration = number | null | 'invalid';

/** Bereich von `durationMin` (DATENMODELL). */
export const DURATION_MIN = 5;
export const DURATION_MAX = 1440;

const MINUTES = /^(\d{1,4})\s*(?:min|m)?$/;
const HOURS = /^(\d{1,2})(?:[.,](\d{1,2}))?\s*(?:h|std)$/;
const HOURS_MINUTES = /^(\d{1,2})\s*(?:h|std)\s*(\d{1,2})\s*(?:min|m)?$/;
const CLOCK = /^(\d{1,2})\s*:\s*(\d{2})$/;

/**
 * Minuten der erkannten Form ohne Bereichsprüfung, `null` = keine erlaubte Form. Für die
 * Fehlermeldung des Editors („nicht erkannt“ oder „außerhalb des Bereichs“); sonst `parseDuration`.
 */
export function parseDurationForm(text: string): number | null {
  return parseForm(text.trim().toLowerCase());
}

function parseForm(text: string): number | null {
  let m = MINUTES.exec(text);
  if (m) return Number(m[1]);
  m = HOURS.exec(text);
  if (m) {
    const hours = Number(m[1]);
    const frac = m[2] ?? '';
    if (frac === '') return hours * 60;
    const den = frac.length === 1 ? 10 : 100;
    // Gerundet auf ganze Minuten; bei höchstens 2 Nachkommastellen gibt es keinen Gleichstand.
    return hours * 60 + Math.round((Number(frac) * 60) / den);
  }
  m = HOURS_MINUTES.exec(text) ?? CLOCK.exec(text);
  if (m) {
    const minutes = Number(m[2]);
    return minutes <= 59 ? Number(m[1]) * 60 + minutes : null;
  }
  return null;
}

/**
 * Liest das Dauer-Feld des Editors: `90`, `45 min`, `1,5 h`, `2std`, `1h30`, `1 h 30 min`, `1:30`.
 * Leer → `null`; keine erlaubte Form oder außerhalb von 5–1440 min → `'invalid'`.
 */
export function parseDuration(text: string): ParsedDuration {
  const t = text.trim().toLowerCase();
  if (t === '') return null;
  const minutes = parseForm(t);
  if (minutes === null || minutes < DURATION_MIN || minutes > DURATION_MAX) return 'invalid';
  return minutes;
}

/** `45 min`, `2 h`, `1 h 30 min`, auch über 24 h (`26 h 15 min`). Für min ≥ 1. */
export function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

function openSubtasks(data: DataSnapshot, id: Id): Task[] {
  return data.tasks.filter((t) => t.parentId === id && !t.deleted && t.completedAt === null);
}

function effectiveOf(task: Task, data: DataSnapshot): number | null {
  if (task.durationMin !== null) return task.durationMin;
  if (task.parentId !== null) return null;
  let sum = 0;
  let any = false;
  for (const s of openSubtasks(data, task.id)) {
    if (s.durationMin === null) continue;
    sum += s.durationMin;
    any = true;
  }
  return any ? sum : null;
}

/**
 * Wirksame Dauer: eigenes `durationMin`, sonst (bei einer Hauptaufgabe) die Summe der offenen,
 * nicht gelöschten Unteraufgaben mit Dauer. Unbekannt/gelöscht oder ohne Dauer → `null`.
 */
export function effectiveDuration(data: DataSnapshot, id: Id): number | null {
  const task = indexTasks(data.tasks).get(id);
  if (task === undefined || task.deleted) return null;
  return effectiveOf(task, data);
}

/**
 * Restzeit im Planer: wirksame Dauer minus die Längen der zugehörigen nicht gelöschten Blöcke
 * (auch vergangener), nicht unter 0. Zugehörig sind die Blöcke der Aufgabe und bei einer
 * Hauptaufgabe die ihrer Unteraufgaben: mit eigener Dauer aller nicht gelöschten, mit Summe nur
 * der offenen. Ohne wirksame Dauer → `null`.
 */
export function remainingDuration(data: DataSnapshot, id: Id): number | null {
  const task = indexTasks(data.tasks).get(id);
  if (task === undefined || task.deleted) return null;
  const effective = effectiveOf(task, data);
  if (effective === null) return null;
  const owners = new Set<Id>([task.id]);
  if (task.parentId === null) {
    const subtasks =
      task.durationMin !== null ? data.tasks.filter((t) => t.parentId === task.id && !t.deleted) : openSubtasks(data, task.id);
    for (const s of subtasks) owners.add(s.id);
  }
  let plannedMs = 0;
  for (const b of data.timeBlocks) {
    if (b.deleted || !owners.has(b.taskId)) continue;
    const length = Date.parse(b.endAt) - Date.parse(b.startAt);
    if (length > 0) plannedMs += length;
  }
  return Math.max(0, effective - Math.floor(plannedMs / 60_000));
}
