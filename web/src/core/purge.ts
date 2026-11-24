/**
 * Aufräumen (AP21) – LOGIK.md Abschnitt 15: `purgeSet(records, before)`.
 *
 * Arbeitet auf **Rohfassungen** (JSON-Objekten wie gespeichert), denn Grabsteine und unbekannte
 * Arten sind keine gültigen Datensätze. Dieselbe Funktion gibt es im Server
 * (`server/src/SyncCore.js`) und in Android; Testfälle: `spec/vectors/purgeSet.json`.
 *
 * Gelesen werden nur der Umschlag (`type`, `id`, `updatedAt`, `deleted`), bei `task`
 * `completedAt` und `parentId`, bei `reminder`/`timeBlock`/`completion` `taskId` und bei
 * `completion` `completedAt`. Alles andere bleibt unbeachtet.
 */
import type { Id, Instant } from './model';
import { compareText } from './order';

/** Ein zu entfernender Datensatz. `type` kann auch eine unbekannte Art sein. */
export interface PurgeEntry {
  type: string;
  id: Id;
}

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const TYPE = /^[A-Za-z]{1,32}$/;
const MAX_ID_LENGTH = 64;

/** Streng `JJJJ-MM-TTThh:mm:ss.sssZ` mit echtem Datum, sonst `NaN` (wie der Server). */
export function strictInstantMs(value: unknown): number {
  if (typeof value !== 'string' || !INSTANT.test(value)) return Number.NaN;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== value) return Number.NaN;
  return ms;
}

type Raw = Record<string, unknown>;

interface Entry {
  record: Raw & { type: string; id: string; deleted: boolean };
  timeMs: number;
}

/** `updatedAt` in ms, wenn der Umschlag gültig ist (SYNC.md, Server Schritt 2), sonst `NaN`. */
function envelopeTime(raw: unknown): number {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return Number.NaN;
  const r = raw as Raw;
  if (typeof r.id !== 'string' || r.id.length < 1 || r.id.length > MAX_ID_LENGTH) return Number.NaN;
  if (typeof r.type !== 'string' || !TYPE.test(r.type)) return Number.NaN;
  if (typeof r.deleted !== 'boolean') return Number.NaN;
  return strictInstantMs(r.updatedAt);
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/**
 * Welche Datensätze endgültig entfernt werden (Grenze `before` = C). Ergebnis: jeder Datensatz
 * höchstens einmal, sortiert nach `type`, dann `id` (UTF-16-Codeeinheiten).
 */
export function purgeSet(records: readonly unknown[], before: Instant): PurgeEntry[] {
  const limit = strictInstantMs(before);
  if (Number.isNaN(limit)) throw new Error('purgeSet: Grenze ist kein gültiger Zeitpunkt');
  const older = (ms: number) => !Number.isNaN(ms) && ms < limit;

  const result = new Map<string, PurgeEntry>();
  const add = (r: Entry['record']) => {
    if (!result.has(r.id)) result.set(r.id, { type: r.type, id: r.id });
  };

  const tasks = new Map<string, Entry>();
  const children = new Map<string, Entry[]>();
  const attached = new Map<string, Entry[]>();

  for (const raw of records) {
    const timeMs = envelopeTime(raw);
    if (Number.isNaN(timeMs)) continue; // ohne gültigen Umschlag: nie entfernt
    const record = raw as Entry['record'];
    const entry: Entry = { record, timeMs };
    if (record.deleted) {
      // Regel 1: Gelöschtes jeder Art vor der Grenze.
      if (timeMs < limit) add(record);
      continue;
    }
    if (record.type === 'task') {
      tasks.set(record.id, entry);
      if (typeof record.parentId === 'string') push(children, record.parentId, entry);
    } else if (record.type === 'reminder' || record.type === 'timeBlock') {
      if (typeof record.taskId === 'string') push(attached, record.taskId, entry);
    } else if (record.type === 'completion') {
      // Regel 3: Verlauf, wenn completedAt und updatedAt älter sind.
      if (older(strictInstantMs(record.completedAt)) && timeMs < limit) add(record);
    }
  }

  // Regel 2: erledigte einmalige Aufgaben samt Zubehör, nur als Ganzes.
  for (const [id, entry] of tasks) {
    const task = entry.record;
    if (!older(strictInstantMs(task.completedAt))) continue;
    const hasParent = typeof task.parentId === 'string';
    if (hasParent) {
      const parent = tasks.get(task.parentId as string);
      // Unteraufgabe einer vorhandenen, erledigten Elternaufgabe: gehört zu deren Baum.
      if (parent !== undefined && !Number.isNaN(strictInstantMs(parent.record.completedAt))) continue;
    }
    const treeTasks = hasParent ? [entry] : [entry, ...(children.get(id) ?? [])];
    const tree = [...treeTasks, ...treeTasks.flatMap((t) => attached.get(t.record.id) ?? [])];
    if (tree.every((e) => e.timeMs < limit)) tree.forEach((e) => add(e.record));
  }

  return [...result.values()].sort((a, b) => compareText(a.type, b.type) || compareText(a.id, b.id));
}
